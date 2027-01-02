import type { ContainerActor } from '@decabill/container-manager-api';
import type { NodeExecResult, ServiceRecord } from '@forepath/decabill/backend/util-contributor-host';
import { BadRequestException, Injectable } from '@nestjs/common';

import { COMPOSE_DEPLOY_TIMEOUT_MS, COMPOSE_READ_TIMEOUT_MS } from '../../constants/compose-projects.constants';
import { CONTAINER_OWNED_EXIT_CODE } from '../../constants/container-manager.constants';
import type { ContainerManagerComposeSaveDto } from '../../dto/container-manager-compose.dto';
import type {
  ContainerManagerActionResponseDto,
  ContainerManagerComposeFilesDto,
} from '../../dto/container-manager.dto';
import type { ComposeLimitsDto, ComposeLimitsUpdateDto } from '../../dto/container-swarm.dto';
import type { ContainerComposeProjectEntity } from '../../entities/container-compose-project.entity';
import { ContainerComposeProjectsRepository } from '../../repositories/container-compose-projects.repository';
import type { ComposeDeployOptions, ComposeGuard, ComposeLocation } from '../../types/compose-projects.types';
import { moduleNetworkText } from '../../utils/compose/compose-labels.utils';
import {
  assertComposeFiles,
  assertProjectName,
  isNameTaken,
  ownedProjectError,
  projectNotFound,
  withFileErrors,
} from '../../utils/compose/compose-project-checks.utils';
import {
  composeDeployInput,
  composeForgetScript,
  composeReadScript,
  composeRemoveScript,
  parseComposeReadOutput,
} from '../../utils/compose/compose-project-scripts.utils';
import { assertComposeFileSizes, managedComposeDirectory } from '../../utils/compose/compose-projects.utils';
import { parseEnvFile } from '../../utils/compose/env-file.utils';
import { checkedLimits } from '../../utils/docker/container-limits.utils';
import { ContainerAccessService } from '../hosts/container-access.service';
import { ContainerOwnersService } from '../hosts/container-owners.service';

import { ContainerComposeFilesService } from './container-compose-files.service';
import { ContainerProjectHostService } from './container-project-host.service';

/** Compose projects as customers change them. */
@Injectable()
export class ContainerProjectsService {
  constructor(
    private readonly access: ContainerAccessService,
    private readonly owners: ContainerOwnersService,
    private readonly projectHost: ContainerProjectHostService,
    private readonly composeFiles: ContainerComposeFilesService,
    private readonly composeProjects: ContainerComposeProjectsRepository,
  ) {}

  async getFiles(
    subscriptionId: string,
    itemId: string,
    name: string,
    actor: ContainerActor,
  ): Promise<ContainerManagerComposeFilesDto> {
    const target = await this.access.resolveHostTarget(subscriptionId, itemId, actor);
    const location = await this.projectHost.locate(target, assertProjectName(name));
    const raw = await this.projectHost.run(
      target,
      composeReadScript(location),
      COMPOSE_READ_TIMEOUT_MS,
      'read the compose files',
    );
    const files = parseComposeReadOutput(raw.stdout);

    await withFileErrors(() => assertComposeFileSizes(files));

    const stored = await this.composeProjects.findByItemAndName(itemId, location.name);

    return {
      name: location.name,
      directory: location.directory,
      configFiles: location.configFiles,
      editable: location.configFiles.length === 1,
      managed: stored?.managed ?? false,
      composeYaml: files.composeYaml,
      env: files.env,
      lastDeployedAt: stored?.lastDeployedAt?.toISOString() ?? null,
      owner: stored?.ownerModule ? this.owners.ownerOf(stored.ownerModule) : null,
      origin: stored?.origin ?? null,
    };
  }

  /** Limits of every service, as the compose file has them. */
  async getLimits(
    subscriptionId: string,
    itemId: string,
    name: string,
    actor: ContainerActor,
  ): Promise<ComposeLimitsDto> {
    const files = await this.getFiles(subscriptionId, itemId, name, actor);
    const { limits } = await withFileErrors(() =>
      this.composeFiles.run({ customer: actor.userId ?? subscriptionId }, 'inspect', files.composeYaml),
    );

    return { services: limits };
  }

  /** Writes limits into the compose file of the project (comments stay) and applies it. */
  async updateLimits(
    subscriptionId: string,
    itemId: string,
    name: string,
    input: ComposeLimitsUpdateDto,
    actor: ContainerActor,
  ): Promise<ContainerManagerActionResponseDto> {
    const limits = checkedLimits(input.services);
    const files = await this.getFiles(subscriptionId, itemId, name, actor);
    const composeYaml = await withFileErrors(() =>
      this.composeFiles.run({ customer: actor.userId ?? subscriptionId }, 'writeLimits', files.composeYaml, limits),
    );

    return await this.update(
      subscriptionId,
      itemId,
      name,
      { composeYaml, env: files.env, pull: input.pull === true },
      actor,
    );
  }

  async create(
    subscriptionId: string,
    itemId: string,
    input: ContainerManagerComposeSaveDto & { name: string; origin?: string },
    actor: ContainerActor,
  ): Promise<ContainerManagerActionResponseDto> {
    const name = assertProjectName(input.name);
    const files = await this.assertUserFiles(actor.userId ?? subscriptionId, input);
    const target = await this.access.resolveHostTarget(subscriptionId, itemId, actor);
    const stored = await this.assertNotOwned(itemId, name);

    if ((await this.projectHost.getState(target, name)).exists) throw isNameTaken(name);

    const directory = managedComposeDirectory(name);
    const location: ComposeLocation = { name, directory, configFiles: [`${directory}/compose.yaml`] };
    const row = {
      subscriptionItemId: itemId,
      name,
      directory,
      managed: true,
      composeYaml: files.composeYaml,
      envFile: files.env || null,
      ownerModule: null,
      ownerRef: null,
      origin: input.origin?.trim() || null,
    };

    await this.projectHost.firstDeploy(target, stored, row, {}, async () => {
      await this.projectHost.deploy(target, location, input, files, 'create', {});
    });
    await this.composeProjects.upsert({ ...row, lastDeployedAt: new Date() });

    return await this.projectHost.done(subscriptionId, itemId, target.ownerUserId, actor, 'create', name);
  }

  async update(
    subscriptionId: string,
    itemId: string,
    name: string,
    input: ContainerManagerComposeSaveDto,
    actor: ContainerActor,
  ): Promise<ContainerManagerActionResponseDto> {
    const files = await this.assertUserFiles(actor.userId ?? subscriptionId, input);
    const target = await this.access.resolveHostTarget(subscriptionId, itemId, actor);
    const location = await this.projectHost.locate(target, assertProjectName(name));

    await this.assertNotOwned(itemId, location.name);

    if (location.configFiles.length !== 1) {
      throw new BadRequestException('Projects started with several compose files cannot be edited here');
    }

    await this.projectHost.deploy(target, location, input, files, 'update', {});
    await this.composeProjects.upsert({
      subscriptionItemId: itemId,
      name: location.name,
      directory: location.directory,
      managed: false,
      composeYaml: files.composeYaml,
      envFile: files.env || null,
      lastDeployedAt: new Date(),
    });

    return await this.projectHost.done(subscriptionId, itemId, target.ownerUserId, actor, 'update', location.name);
  }

  /** Re-applies the current files: validate, optional pull, `up -d --force-recreate` (optionally renewing volumes). */
  async redeploy(
    subscriptionId: string,
    itemId: string,
    name: string,
    options: ComposeDeployOptions,
    actor: ContainerActor,
  ): Promise<ContainerManagerActionResponseDto> {
    const target = await this.access.resolveHostTarget(subscriptionId, itemId, actor);
    const location = await this.projectHost.locate(target, assertProjectName(name));

    await this.assertNotOwned(itemId, location.name);
    await this.projectHost.deploy(target, location, { ...options, forceRecreate: true }, undefined, 'redeploy', {});
    await this.composeProjects.markDeployed(itemId, location.name, new Date());

    return await this.projectHost.done(subscriptionId, itemId, target.ownerUserId, actor, 'redeploy', location.name);
  }

  async remove(
    subscriptionId: string,
    itemId: string,
    name: string,
    options: { volumes?: boolean },
    actor: ContainerActor,
  ): Promise<ContainerManagerActionResponseDto> {
    const target = await this.access.resolveHostTarget(subscriptionId, itemId, actor);
    const projectName = assertProjectName(name);
    const stored = await this.composeProjects.findByItemAndName(itemId, projectName);
    const { exists, location } = await this.projectHost.getState(target, projectName);

    if (
      stored?.ownerModule &&
      (await this.projectHost.leftOverOwners(target, itemId, projectName, stored)).length === 0
    ) {
      throw ownedProjectError(this.owners.ownerOf(stored.ownerModule));
    }

    if (location) {
      await this.takeDown(target, itemId, location, stored, options.volumes === true);
    } else if (exists || !stored) {
      throw projectNotFound(projectName);
    } else if (stored.managed) {
      // Removed on the server: only the files of Decabill are left.
      await this.projectHost.run(
        target,
        composeForgetScript(projectName, true),
        COMPOSE_READ_TIMEOUT_MS,
        'remove the files',
        composeDeployInput({ composeYaml: stored.composeYaml, env: '' }),
      );
    }

    await this.composeProjects.delete(itemId, projectName);

    return await this.projectHost.done(subscriptionId, itemId, target.ownerUserId, actor, 'remove', projectName);
  }

  /** Projects of other add-ons are refused, except for those nobody knows any more. */
  private async takeDown(
    target: { item: ServiceRecord },
    itemId: string,
    location: ComposeLocation,
    stored: ContainerComposeProjectEntity | null,
    volumes: boolean,
  ): Promise<void> {
    const attempt = async (removeDirectory: boolean, guard: ComposeGuard): Promise<NodeExecResult> =>
      await this.projectHost.run(
        target,
        composeRemoveScript(location, { volumes, removeDirectory }, guard),
        COMPOSE_DEPLOY_TIMEOUT_MS,
        'remove the project',
      );
    let result = await attempt(stored?.managed === true && !stored.ownerModule, {});

    if (result.code === CONTAINER_OWNED_EXIT_CODE) {
      const leftOver = await this.projectHost.leftOverOwners(target, itemId, location.name, stored);

      // The files hold the passwords of the data, so they stay as long as it does.
      if (leftOver.length > 0) result = await attempt(volumes, { leftOver });
    }

    this.projectHost.throwIfOwnedRefusal(result);

    if (result.code !== 0)
      throw this.projectHost.refused(location.name, result, 'Docker Compose could not remove the project');
  }

  /** Refuses Container Manager changes to a project another add-on manages (stored owner). */
  private async assertNotOwned(itemId: string, name: string): Promise<ContainerComposeProjectEntity | null> {
    const stored = await this.composeProjects.findByItemAndName(itemId, name);

    if (stored?.ownerModule) {
      throw ownedProjectError(this.owners.ownerOf(stored.ownerModule));
    }

    return stored;
  }

  /** User input: the ownership labels are reserved for the owning add-on. */
  private async assertUserFiles(
    customer: string,
    input: ContainerManagerComposeSaveDto,
  ): Promise<{ composeYaml: string; env: string }> {
    const files = await assertComposeFiles(input);
    const reserved = await withFileErrors(() =>
      this.composeFiles.run({ customer }, 'ownershipLabel', files.composeYaml, files.env),
    );

    if (reserved) {
      throw new BadRequestException('The io.decabill.owner labels are reserved for add-ons that manage a project');
    }

    const network = await withFileErrors(() =>
      this.composeFiles.run({ customer }, 'moduleNetwork', files.composeYaml, parseEnvFile(files.env)),
    );

    if (network) throw new BadRequestException(moduleNetworkText(network));

    return files;
  }
}
