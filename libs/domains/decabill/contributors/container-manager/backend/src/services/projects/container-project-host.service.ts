import type { ContainerActor, ContainerProjectOwner } from '@decabill/container-manager-api';
import type { NodeExecResult, ServiceRecord } from '@forepath/decabill/backend/util-contributor-host';
import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';

import {
  COMPOSE_DEPLOY_TIMEOUT_MS,
  COMPOSE_INVALID_EXIT_CODE,
  COMPOSE_READ_TIMEOUT_MS,
} from '../../constants/compose-projects.constants';
import { CONTAINER_FOREIGN_EXIT_CODE, CONTAINER_OWNED_EXIT_CODE } from '../../constants/container-manager.constants';
import type { ContainerManagerActionResponseDto } from '../../dto/container-manager.dto';
import type { ContainerComposeProjectEntity } from '../../entities/container-compose-project.entity';
import { ContainerComposeProjectsRepository } from '../../repositories/container-compose-projects.repository';
import type { ComposeDeployOptions, ComposeGuard, ComposeLocation } from '../../types/compose-projects.types';
import {
  composeErrorReason,
  isNameTaken,
  ownedProjectError,
  projectNotFound,
} from '../../utils/compose/compose-project-checks.utils';
import {
  composeClaimScript,
  composeDeployInput,
  composeDeployScript,
  composeForgetScript,
  composeVolumeNames,
} from '../../utils/compose/compose-project-scripts.utils';
import { parseComposeLsEntry } from '../../utils/compose/compose-projects.utils';
import {
  parseOwnedRefusal,
  parseProjectOwners,
  projectOwnersScript,
  projectPartlyForeignText,
} from '../../utils/compose/project-owner-scripts.utils';
import { parseJsonArray } from '../../utils/docker/docker-output.utils';
import { ContainerAccessService } from '../hosts/container-access.service';
import { ContainerHostService } from '../hosts/container-host.service';
import { ContainerOwnersService } from '../hosts/container-owners.service';

/** Finds, deploys and claims compose projects on a server. */
@Injectable()
export class ContainerProjectHostService {
  constructor(
    private readonly access: ContainerAccessService,
    private readonly host: ContainerHostService,
    private readonly owners: ContainerOwnersService,
    private readonly composeProjects: ContainerComposeProjectsRepository,
  ) {}

  /**
   * The name is written down before anything is deployed: what a deployment that fails or is interrupted leaves on the
   * host still belongs to its owner, who can repeat or remove it, and nobody else can take the name meanwhile. Without a
   * record, nothing that is on the host already is taken over; the record of a project that was only edited here says
   * nothing about the folder.
   */
  async firstDeploy(
    target: { item: ServiceRecord },
    stored: ContainerComposeProjectEntity | null,
    row: Parameters<ContainerComposeProjectsRepository['claim']>[0],
    guard: ComposeGuard,
    deploy: () => Promise<void>,
  ): Promise<void> {
    if (stored?.managed) return await deploy();

    const { subscriptionItemId, name } = row;
    const volumes = guard.owner ? composeVolumeNames(row.composeYaml, name) : [];
    const result = await this.run(
      target,
      composeClaimScript(name, volumes, guard),
      COMPOSE_READ_TIMEOUT_MS,
      'check the name of the project',
    );

    if (result.code !== 0) throw new ConflictException(composeErrorReason(result.stderr, 'Docker does not answer'));

    if (stored) await this.composeProjects.delete(subscriptionItemId, name);

    if (!(await this.composeProjects.claim(row))) throw isNameTaken(name);

    try {
      await deploy();
    } catch (error) {
      // An answer that does not come tells nothing: the record stays then.
      const left = await this.getState(target, name).then(
        ({ exists }) => exists,
        () => true,
      );

      if (!left) {
        await this.run(target, composeForgetScript(name), COMPOSE_READ_TIMEOUT_MS, 'remove the files').catch(
          () => undefined,
        );
        await this.composeProjects.delete(subscriptionItemId, name);
      }

      throw error;
    }
  }

  /**
   * Owners of a project that do not exist any more: the record (if there is one) and every container have to name one,
   * all of the same add-on, which does not know any of them on this server. Otherwise empty. The references are random
   * and never come back, so what is left over stays it; the scripts ask for exactly these owners again.
   */
  async leftOverOwners(
    target: { item: ServiceRecord },
    itemId: string,
    name: string,
    stored: ContainerComposeProjectEntity | null,
    requester?: ContainerProjectOwner,
  ): Promise<ContainerProjectOwner[]> {
    const recorded =
      stored?.ownerModule && stored.ownerRef ? [{ module: stored.ownerModule, ref: stored.ownerRef }] : [];

    if (recorded.length > 0 && !(await this.owners.areLeftOver(itemId, name, recorded))) return [];

    const result = await this.run(target, projectOwnersScript(name), COMPOSE_READ_TIMEOUT_MS, 'read the project');
    const lines = (result.stdout ?? '').split('\n').filter((line) => line.trim());
    const running = parseProjectOwners(lines);

    if (result.code !== 0 || (lines.length > 0 && !running)) return [];

    const owners = [...(running ?? []), ...recorded].filter(
      ({ module, ref }, index, all) =>
        !(module === requester?.module && ref === requester.ref) &&
        all.findIndex((other) => other.module === module && other.ref === ref) === index,
    );

    return (await this.owners.areLeftOver(itemId, name, owners)) ? owners : [];
  }

  /** What the scripts for projects of an add-on refused, or what Docker says. */
  refused(name: string, result: { code: number | null; stderr?: string }, fallback: string): ConflictException {
    if (result.code !== CONTAINER_FOREIGN_EXIT_CODE)
      return new ConflictException(composeErrorReason(result.stderr, fallback));

    return /foreign:some/.test(result.stderr ?? '')
      ? new ConflictException(projectPartlyForeignText(name))
      : isNameTaken(name);
  }

  /** Host-side refusal (ownership label found by the guard script). */
  throwIfOwnedRefusal(result: { code: number | null; stderr?: string }): void {
    if (result.code !== CONTAINER_OWNED_EXIT_CODE) return;

    const module = parseOwnedRefusal(result.stderr);

    if (module) {
      throw ownedProjectError(this.owners.ownerOf(module));
    }
  }

  async deploy(
    target: { item: ServiceRecord },
    location: ComposeLocation,
    options: ComposeDeployOptions,
    files: { composeYaml: string; env: string } | undefined,
    action: string,
    guard: ComposeGuard,
  ): Promise<void> {
    // File contents go to the script's stdin, never into the command line.
    const result = await this.run(
      target,
      composeDeployScript(location, options, files !== undefined, guard),
      COMPOSE_DEPLOY_TIMEOUT_MS,
      `${action} the project`,
      files ? composeDeployInput(files) : undefined,
    );

    this.throwIfOwnedRefusal(result);

    if (result.code === COMPOSE_INVALID_EXIT_CODE) {
      throw new BadRequestException(composeErrorReason(result.stderr, 'The compose file is not valid'));
    }

    if (result.code !== 0) throw this.refused(location.name, result, 'Docker Compose could not deploy the project');
  }

  async locate(target: { item: ServiceRecord }, name: string): Promise<ComposeLocation> {
    const { location } = await this.getState(target, name);

    if (!location) throw projectNotFound(name);

    return location;
  }

  /** `exists` without a location: started from files whose paths are not usable here. */
  async getState(
    target: { item: ServiceRecord },
    name: string,
  ): Promise<{ exists: boolean; location: ComposeLocation | null }> {
    const result = await this.run(
      target,
      `docker compose ls -a --format json`,
      COMPOSE_READ_TIMEOUT_MS,
      'list the compose projects',
    );

    if (result.code !== 0) {
      throw new BadRequestException('Docker Compose is not available on this host');
    }

    for (const entry of parseJsonArray(result.stdout)) {
      if (entry['Name'] === name) {
        return { exists: true, location: parseComposeLsEntry(entry) };
      }
    }

    return { exists: false, location: null };
  }

  async run(
    target: { item: ServiceRecord },
    command: string,
    timeoutMs: number,
    what: string,
    input?: string,
  ): Promise<NodeExecResult> {
    try {
      // Node agent when connected, otherwise SSH (waits for sshd up to the read timeout, as before). `input` goes to
      // the command's stdin on both.
      return await this.host.runOnHost(target.item, command, timeoutMs, COMPOSE_READ_TIMEOUT_MS, input);
    } catch {
      throw new BadRequestException(`Could not ${what} on the server`);
    }
  }

  async done(
    subscriptionId: string,
    itemId: string,
    ownerUserId: string,
    actor: ContainerActor,
    action: ContainerManagerActionResponseDto['action'],
    name: string,
  ): Promise<ContainerManagerActionResponseDto> {
    await this.access.recordAction(subscriptionId, itemId, ownerUserId, actor, {
      action,
      resourceType: 'compose',
      resourceId: name,
    });

    return { action, resourceType: 'compose', resourceId: name, performedAt: new Date().toISOString() };
  }
}
