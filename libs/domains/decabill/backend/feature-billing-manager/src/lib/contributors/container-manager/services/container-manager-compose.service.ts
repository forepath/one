import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';

import type { SubscriptionItemEntity } from '../../../entities/subscription-item.entity';
import {
  CONTAINER_FOREIGN_EXIT_CODE,
  CONTAINER_MANAGER_OWNED_BY_MODULE_CODE,
  CONTAINER_OWNED_EXIT_CODE,
  CONTAINER_OWNER_MODULE_PATTERN,
  CONTAINER_OWNER_REF_PATTERN,
} from '../constants/container-manager.constants';
import type { ContainerManagerComposeSaveDto } from '../dto/container-manager-compose.dto';
import type {
  ContainerManagerActionResponseDto,
  ContainerManagerComposeFilesDto,
  ContainerManagerOwnerDto,
} from '../dto/container-manager.dto';
import type { ComposeLimitsDto, ComposeLimitsUpdateDto } from '../dto/container-swarm.dto';
import type { ContainerComposeProjectEntity } from '../entities/container-compose-project.entity';
import { ContainerComposeProjectsRepository } from '../repositories/container-compose-projects.repository';
import { parseEnvFile } from '../utils/container-compose-document.utils';
import {
  COMPOSE_INVALID_EXIT_CODE,
  assertComposeFileSizes,
  composeClaimScript,
  composeDeployInput,
  composeDeployScript,
  composeForgetScript,
  composeReadScript,
  composeRemoveScript,
  composeVolumeNames,
  isComposeProjectName,
  managedComposeDirectory,
  moduleNetworkText,
  parseComposeLsEntry,
  parseComposeReadOutput,
  parseOwnedRefusal,
  parseProjectOwners,
  projectOwnersScript,
  projectPartlyForeignText,
  projectTakenText,
  type ComposeDeployOptions,
  type ComposeGuard,
  type ComposeLocation,
  type ComposeOwner,
} from '../utils/container-manager-compose.utils';
import { checkedLimits } from '../utils/container-manager-limits.utils';
import { parseJsonArray } from '../utils/container-manager-resources.utils';

import { composeFileException, ContainerComposeFilesService } from './container-compose-files.service';
import { ContainerManagerService } from './container-manager.service';

const READ_TIMEOUT_MS = 60_000;
/** Pulls and image downloads can take a while. */
const DEPLOY_TIMEOUT_MS = 10 * 60_000;
const MAX_ERROR_CHARS = 2_000;

type Actor = { userId?: string; asAdmin?: boolean; actorUserId?: string };

export interface OwnedProjectInput extends ComposeDeployOptions {
  name: string;
  composeYaml: string;
  env: string;
  replaceLeftOver?: boolean;
}

/** Host target of an owned deployment (resolved by the module API; the calling add-on authorizes its users). */
export interface ComposeHostTarget {
  subscriptionId: string;
  itemId: string;
  item: SubscriptionItemEntity;
  ownerUserId: string;
}

/**
 * Compose projects of a service: read, create (`/opt/compose/<name>`), update and redeploy (validate, optional pull,
 * `up -d`) and remove (`down`, volumes optional). Files are written through the node agent or over SSH; the last applied compose file and `.env`
 * are stored encrypted. Every change is audited and published as `addon.action_performed` (no file contents).
 */
@Injectable()
export class ContainerManagerComposeService {
  private readonly logger = new Logger(ContainerManagerComposeService.name);

  constructor(
    private readonly containerManager: ContainerManagerService,
    private readonly projects: ContainerComposeProjectsRepository,
    private readonly composeFiles: ContainerComposeFilesService,
  ) {}

  async getFiles(
    subscriptionId: string,
    itemId: string,
    name: string,
    actor: Actor,
  ): Promise<ContainerManagerComposeFilesDto> {
    const target = await this.containerManager.resolveHostTarget(subscriptionId, itemId, actor);
    const location = await this.locate(target, this.assertName(name));
    const raw = await this.run(target, composeReadScript(location), READ_TIMEOUT_MS, 'read the compose files');
    const files = parseComposeReadOutput(raw.stdout);

    await this.fileErrors(() => assertComposeFileSizes(files));

    const stored = await this.projects.findByItemAndName(itemId, location.name);

    return {
      name: location.name,
      directory: location.directory,
      configFiles: location.configFiles,
      editable: location.configFiles.length === 1,
      managed: stored?.managed ?? false,
      composeYaml: files.composeYaml,
      env: files.env,
      lastDeployedAt: stored?.lastDeployedAt?.toISOString() ?? null,
      owner: stored?.ownerModule ? this.containerManager.ownerOf(stored.ownerModule) : null,
      origin: stored?.origin ?? null,
    };
  }

  /** Limits of every service, as the compose file has them. */
  async getLimits(subscriptionId: string, itemId: string, name: string, actor: Actor): Promise<ComposeLimitsDto> {
    const files = await this.getFiles(subscriptionId, itemId, name, actor);
    const { limits } = await this.fileErrors(() =>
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
    actor: Actor,
  ): Promise<ContainerManagerActionResponseDto> {
    const limits = checkedLimits(input.services);
    const files = await this.getFiles(subscriptionId, itemId, name, actor);
    const composeYaml = await this.fileErrors(() =>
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
    actor: Actor,
  ): Promise<ContainerManagerActionResponseDto> {
    const name = this.assertName(input.name);
    const files = await this.assertUserFiles(actor.userId ?? subscriptionId, input);
    const target = await this.containerManager.resolveHostTarget(subscriptionId, itemId, actor);
    const stored = await this.assertNotOwned(itemId, name);

    if ((await this.find(target, name)).exists) throw this.nameTaken(name);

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

    await this.firstDeploy(target, stored, row, {}, async () => {
      await this.deploy(target, location, input, files, 'create', {});
    });
    await this.projects.upsert({ ...row, lastDeployedAt: new Date() });

    return await this.done(subscriptionId, itemId, target.ownerUserId, actor, 'create', name);
  }

  async update(
    subscriptionId: string,
    itemId: string,
    name: string,
    input: ContainerManagerComposeSaveDto,
    actor: Actor,
  ): Promise<ContainerManagerActionResponseDto> {
    const files = await this.assertUserFiles(actor.userId ?? subscriptionId, input);
    const target = await this.containerManager.resolveHostTarget(subscriptionId, itemId, actor);
    const location = await this.locate(target, this.assertName(name));

    await this.assertNotOwned(itemId, location.name);

    if (location.configFiles.length !== 1) {
      throw new BadRequestException('Projects started with several compose files cannot be edited here');
    }

    await this.deploy(target, location, input, files, 'update', {});
    await this.projects.upsert({
      subscriptionItemId: itemId,
      name: location.name,
      directory: location.directory,
      managed: false,
      composeYaml: files.composeYaml,
      envFile: files.env || null,
      lastDeployedAt: new Date(),
    });

    return await this.done(subscriptionId, itemId, target.ownerUserId, actor, 'update', location.name);
  }

  /** Re-applies the current files: validate, optional pull, `up -d --force-recreate` (optionally renewing volumes). */
  async redeploy(
    subscriptionId: string,
    itemId: string,
    name: string,
    options: ComposeDeployOptions,
    actor: Actor,
  ): Promise<ContainerManagerActionResponseDto> {
    const target = await this.containerManager.resolveHostTarget(subscriptionId, itemId, actor);
    const location = await this.locate(target, this.assertName(name));

    await this.assertNotOwned(itemId, location.name);
    await this.deploy(target, location, { ...options, forceRecreate: true }, undefined, 'redeploy', {});
    await this.projects.markDeployed(itemId, location.name, new Date());

    return await this.done(subscriptionId, itemId, target.ownerUserId, actor, 'redeploy', location.name);
  }

  async remove(
    subscriptionId: string,
    itemId: string,
    name: string,
    options: { volumes?: boolean },
    actor: Actor,
  ): Promise<ContainerManagerActionResponseDto> {
    const target = await this.containerManager.resolveHostTarget(subscriptionId, itemId, actor);
    const projectName = this.assertName(name);
    const stored = await this.projects.findByItemAndName(itemId, projectName);
    const { exists, location } = await this.find(target, projectName);

    if (stored?.ownerModule && (await this.leftOverOwners(target, itemId, projectName, stored)).length === 0) {
      throw this.ownedError(this.containerManager.ownerOf(stored.ownerModule));
    }

    if (location) {
      await this.takeDown(target, itemId, location, stored, options.volumes === true);
    } else if (exists || !stored) {
      throw this.notFound(projectName);
    } else if (stored.managed) {
      // Removed on the server: only the files of Decabill are left.
      await this.run(
        target,
        composeForgetScript(projectName, true),
        READ_TIMEOUT_MS,
        'remove the files',
        composeDeployInput({ composeYaml: stored.composeYaml, env: '' }),
      );
    }

    await this.projects.delete(itemId, projectName);

    return await this.done(subscriptionId, itemId, target.ownerUserId, actor, 'remove', projectName);
  }

  /** Projects of other add-ons are refused, except for those nobody knows any more. */
  private async takeDown(
    target: { item: SubscriptionItemEntity },
    itemId: string,
    location: ComposeLocation,
    stored: ContainerComposeProjectEntity | null,
    volumes: boolean,
  ): Promise<void> {
    const attempt = async (removeDirectory: boolean, guard: ComposeGuard) =>
      await this.run(
        target,
        composeRemoveScript(location, { volumes, removeDirectory }, guard),
        DEPLOY_TIMEOUT_MS,
        'remove the project',
      );
    let result = await attempt(stored?.managed === true && !stored.ownerModule, {});

    if (result.code === CONTAINER_OWNED_EXIT_CODE) {
      const leftOver = await this.leftOverOwners(target, itemId, location.name, stored);

      // The files hold the passwords of the data, so they stay as long as it does.
      if (leftOver.length > 0) result = await attempt(volumes, { leftOver });
    }

    this.throwIfOwnedRefusal(result);

    if (result.code !== 0) throw this.refused(location.name, result, 'Docker Compose could not remove the project');
  }

  // ---- Owned projects (module API of another add-on) ----

  /**
   * Creates or updates a project another add-on manages (`/opt/compose/<name>`). Refused when a project of that name
   * exists and belongs to someone else (the Container Manager, the host or another owner). One whose owner does not
   * exist any more is replaced with `replaceLeftOver` (its volumes stay), and named as such without it.
   */
  async deployOwned(
    target: ComposeHostTarget,
    owner: ComposeOwner,
    input: OwnedProjectInput,
    actor: Actor = {},
  ): Promise<ContainerManagerActionResponseDto> {
    const checkedOwner = this.assertOwner(owner);
    const name = this.assertName(input.name);
    const files = await this.assertFiles(input);
    const recorded = await this.projects.findByItemAndName(target.itemId, name);
    const { exists, location: found } = await this.find(target, name);
    const foreign = recorded && !this.ownedBy(recorded, checkedOwner) ? recorded : null;
    const leftOver =
      exists || foreign ? await this.leftOverOwners(target, target.itemId, name, foreign, checkedOwner) : [];

    if (foreign && leftOver.length === 0) {
      throw exists
        ? this.nameTaken(name)
        : new ConflictException(`A compose project named ${name} is already recorded for this service`);
    }

    if (exists && leftOver.length > 0 && !input.replaceLeftOver) {
      throw new ConflictException(
        `The compose project ${name} on this server is left over from an application that is not installed here any more. Remove it in Containers first, or choose another name.`,
      );
    }

    if (foreign) await this.projects.delete(target.itemId, name);

    const stored = foreign ? null : recorded;
    const existing = exists && leftOver.length === 0 ? found : null;
    const directory = managedComposeDirectory(name);
    const location: ComposeLocation = existing ?? { name, directory, configFiles: [`${directory}/compose.yaml`] };

    if (location.configFiles.length !== 1 || location.directory !== directory) {
      throw new ConflictException(`Compose project ${name} is not in ${directory}`);
    }

    const row = {
      subscriptionItemId: target.itemId,
      name,
      directory,
      managed: true,
      composeYaml: files.composeYaml,
      envFile: files.env || null,
      ownerModule: checkedOwner.module,
      ownerRef: checkedOwner.ref,
      origin: null,
    };
    const guard: ComposeGuard = { owner: checkedOwner, leftOver };

    await this.firstDeploy(target, stored, row, guard, async () => {
      await this.deploy(target, location, input, files, existing ? 'update' : 'create', guard);
    });
    await this.projects.upsert({ ...row, lastDeployedAt: new Date() });

    return await this.done(
      target.subscriptionId,
      target.itemId,
      target.ownerUserId,
      actor,
      existing ? 'update' : 'create',
      name,
    );
  }

  /** Re-applies an owned project (validate, optional pull, `up -d --force-recreate`). */
  async redeployOwned(
    target: ComposeHostTarget,
    owner: ComposeOwner,
    name: string,
    options: ComposeDeployOptions,
    actor: Actor = {},
  ): Promise<ContainerManagerActionResponseDto> {
    const checkedOwner = this.assertOwner(owner);
    const location = await this.locateOwned(target, checkedOwner, name);

    await this.deploy(target, location, { ...options, forceRecreate: true }, undefined, 'redeploy', {
      owner: checkedOwner,
    });
    await this.projects.markDeployed(target.itemId, location.name, new Date());

    return await this.done(target.subscriptionId, target.itemId, target.ownerUserId, actor, 'redeploy', location.name);
  }

  /**
   * Removes an owned project (`down`, volumes optional, directory removed). A project that is already gone from the
   * host only loses its stored row. One of the same name that belongs to somebody else is left alone, with its volumes
   * and its folder: the deployment was refused because of it, or it took the place of the former one.
   */
  async removeOwned(
    target: ComposeHostTarget,
    owner: ComposeOwner,
    name: string,
    options: { volumes?: boolean },
    actor: Actor = {},
  ): Promise<ContainerManagerActionResponseDto> {
    const checkedOwner = this.assertOwner(owner);
    const projectName = this.assertName(name);
    const stored = await this.projects.findByItemAndName(target.itemId, projectName);

    if (stored && !this.ownedBy(stored, checkedOwner)) {
      throw new ConflictException(`Compose project ${projectName} is not managed by ${checkedOwner.module}`);
    }

    const { location } = await this.find(target, projectName);

    if (location) {
      const result = await this.run(
        target,
        composeRemoveScript(
          location,
          {
            volumes: options.volumes === true,
            removeDirectory: location.directory === managedComposeDirectory(projectName),
          },
          { owner: checkedOwner },
        ),
        DEPLOY_TIMEOUT_MS,
        'remove the project',
      );

      if (result.code === CONTAINER_FOREIGN_EXIT_CODE) {
        // Some containers belong to it, others do not: removing would hit both, and leaving would forget what runs.
        if (!/foreign:all/.test(result.stderr ?? ''))
          throw new ConflictException(projectPartlyForeignText(projectName));

        this.logger.warn(
          `The compose project ${projectName} on ${target.itemId} does not belong to ${checkedOwner.module} (${checkedOwner.ref}): left alone`,
        );
      } else if (result.code !== 0) {
        throw new ConflictException(this.reason(result.stderr, 'Docker Compose could not remove the project'));
      }
    }

    if (stored) await this.projects.delete(target.itemId, projectName);

    return await this.done(target.subscriptionId, target.itemId, target.ownerUserId, actor, 'remove', projectName);
  }

  /** The project is on the server, and nobody who owned it exists any more. */
  async isLeftOver(target: ComposeHostTarget, name: string): Promise<boolean> {
    return (await this.leftOverOwners(target, target.itemId, this.assertName(name), null)).length > 0;
  }

  /** Stored projects of one owner on a service. */
  async listOwned(itemId: string, ownerModule: string): Promise<ContainerComposeProjectEntity[]> {
    return await this.projects.findOwnedByItem(itemId, ownerModule);
  }

  /** Database only (subscription teardown: the server goes away). */
  async deleteOwnedRows(itemId: string, ownerModule: string): Promise<void> {
    await this.projects.deleteOwned(itemId, ownerModule);
  }

  // ---- Internals ----

  /**
   * The name is written down before anything is deployed: what a deployment that fails or is interrupted leaves on the
   * host still belongs to its owner, who can repeat or remove it, and nobody else can take the name meanwhile. Without a
   * record, nothing that is on the host already is taken over; the record of a project that was only edited here says
   * nothing about the folder.
   */
  private async firstDeploy(
    target: { item: SubscriptionItemEntity },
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
      READ_TIMEOUT_MS,
      'check the name of the project',
    );

    if (result.code !== 0) throw new ConflictException(this.reason(result.stderr, 'Docker does not answer'));

    if (stored) await this.projects.delete(subscriptionItemId, name);

    if (!(await this.projects.claim(row))) throw this.nameTaken(name);

    try {
      await deploy();
    } catch (error) {
      // An answer that does not come tells nothing: the record stays then.
      const left = await this.find(target, name).then(
        ({ exists }) => exists,
        () => true,
      );

      if (!left) {
        await this.run(target, composeForgetScript(name), READ_TIMEOUT_MS, 'remove the files').catch(() => undefined);
        await this.projects.delete(subscriptionItemId, name);
      }

      throw error;
    }
  }

  private nameTaken(name: string): ConflictException {
    return new ConflictException(projectTakenText(name));
  }

  /**
   * Owners of a project that do not exist any more: the record (if there is one) and every container have to name one,
   * all of the same add-on, which does not know any of them on this server. Otherwise empty. The references are random
   * and never come back, so what is left over stays it; the scripts ask for exactly these owners again.
   */
  private async leftOverOwners(
    target: { item: SubscriptionItemEntity },
    itemId: string,
    name: string,
    stored: ContainerComposeProjectEntity | null,
    requester?: ComposeOwner,
  ): Promise<ComposeOwner[]> {
    const recorded =
      stored?.ownerModule && stored.ownerRef ? [{ module: stored.ownerModule, ref: stored.ownerRef }] : [];

    if (recorded.length > 0 && !(await this.containerManager.areLeftOver(itemId, name, recorded))) return [];

    const result = await this.run(target, projectOwnersScript(name), READ_TIMEOUT_MS, 'read the project');
    const lines = (result.stdout ?? '').split('\n').filter((line) => line.trim());
    const running = parseProjectOwners(lines);

    if (result.code !== 0 || (lines.length > 0 && !running)) return [];

    const owners = [...(running ?? []), ...recorded].filter(
      ({ module, ref }, index, all) =>
        !(module === requester?.module && ref === requester.ref) &&
        all.findIndex((other) => other.module === module && other.ref === ref) === index,
    );

    return (await this.containerManager.areLeftOver(itemId, name, owners)) ? owners : [];
  }

  /** What the scripts for projects of an add-on refused, or what Docker says. */
  private refused(name: string, result: { code: number; stderr?: string }, fallback: string): ConflictException {
    if (result.code !== CONTAINER_FOREIGN_EXIT_CODE) return new ConflictException(this.reason(result.stderr, fallback));

    return /foreign:some/.test(result.stderr ?? '')
      ? new ConflictException(projectPartlyForeignText(name))
      : this.nameTaken(name);
  }

  /** Refuses Container Manager changes to a project another add-on manages (stored owner). */
  private async assertNotOwned(itemId: string, name: string): Promise<ContainerComposeProjectEntity | null> {
    const stored = await this.projects.findByItemAndName(itemId, name);

    if (stored?.ownerModule) {
      throw this.ownedError(this.containerManager.ownerOf(stored.ownerModule));
    }

    return stored;
  }

  /** Host-side refusal (ownership label found by the guard script). */
  private throwIfOwnedRefusal(result: { code: number; stderr?: string }): void {
    if (result.code !== CONTAINER_OWNED_EXIT_CODE) return;

    const module = parseOwnedRefusal(result.stderr);

    if (module) {
      throw this.ownedError(this.containerManager.ownerOf(module));
    }
  }

  private ownedError(owner: ContainerManagerOwnerDto): ConflictException {
    return new ConflictException({
      statusCode: 409,
      error: 'Conflict',
      code: CONTAINER_MANAGER_OWNED_BY_MODULE_CODE,
      message: `Managed by ${owner.label}`,
      owner,
    });
  }

  private ownedBy(stored: ContainerComposeProjectEntity | null, owner: ComposeOwner): boolean {
    return !!stored && stored.ownerModule === owner.module && stored.ownerRef === owner.ref;
  }

  private assertOwner(owner: ComposeOwner): ComposeOwner {
    if (
      !CONTAINER_OWNER_MODULE_PATTERN.test(owner?.module ?? '') ||
      owner.module === 'container-manager' ||
      !CONTAINER_OWNER_REF_PATTERN.test(owner?.ref ?? '')
    ) {
      throw new BadRequestException('Invalid compose project owner');
    }

    return owner;
  }

  private async locateOwned(target: ComposeHostTarget, owner: ComposeOwner, name: string): Promise<ComposeLocation> {
    const projectName = this.assertName(name);
    const stored = await this.projects.findByItemAndName(target.itemId, projectName);

    if (!this.ownedBy(stored, owner)) {
      throw new NotFoundException(`Compose project ${projectName} is not managed by ${owner.module}`);
    }

    return await this.locate(target, projectName);
  }

  /** User input: the ownership labels are reserved for the owning add-on. */
  private async assertUserFiles(
    customer: string,
    input: ContainerManagerComposeSaveDto,
  ): Promise<{ composeYaml: string; env: string }> {
    const files = await this.assertFiles(input);
    const reserved = await this.fileErrors(() =>
      this.composeFiles.run({ customer }, 'ownershipLabel', files.composeYaml, files.env),
    );

    if (reserved) {
      throw new BadRequestException('The io.decabill.owner labels are reserved for add-ons that manage a project');
    }

    const network = await this.fileErrors(() =>
      this.composeFiles.run({ customer }, 'moduleNetwork', files.composeYaml, parseEnvFile(files.env)),
    );

    if (network) throw new BadRequestException(moduleNetworkText(network));

    return files;
  }

  private async deploy(
    target: { item: SubscriptionItemEntity },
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
      DEPLOY_TIMEOUT_MS,
      `${action} the project`,
      files ? composeDeployInput(files) : undefined,
    );

    this.throwIfOwnedRefusal(result);

    if (result.code === COMPOSE_INVALID_EXIT_CODE) {
      throw new BadRequestException(this.reason(result.stderr, 'The compose file is not valid'));
    }

    if (result.code !== 0) throw this.refused(location.name, result, 'Docker Compose could not deploy the project');
  }

  private async locate(target: { item: SubscriptionItemEntity }, name: string): Promise<ComposeLocation> {
    const { location } = await this.find(target, name);

    if (!location) throw this.notFound(name);

    return location;
  }

  private notFound(name: string): NotFoundException {
    return new NotFoundException(`Compose project ${name} not found on this host`);
  }

  /** `exists` without a location: started from files whose paths are not usable here. */
  private async find(
    target: { item: SubscriptionItemEntity },
    name: string,
  ): Promise<{ exists: boolean; location: ComposeLocation | null }> {
    const result = await this.run(
      target,
      `docker compose ls -a --format json`,
      READ_TIMEOUT_MS,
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

  private async run(
    target: { item: SubscriptionItemEntity },
    command: string,
    timeoutMs: number,
    what: string,
    input?: string,
  ) {
    try {
      // Node agent when connected, otherwise SSH (waits for sshd up to the read timeout, as before). `input` goes to
      // the command's stdin on both.
      return await this.containerManager.runOnHost(target.item, command, timeoutMs, READ_TIMEOUT_MS, input);
    } catch {
      throw new BadRequestException(`Could not ${what} on the server`);
    }
  }

  private async done(
    subscriptionId: string,
    itemId: string,
    ownerUserId: string,
    actor: Actor,
    action: ContainerManagerActionResponseDto['action'],
    name: string,
  ): Promise<ContainerManagerActionResponseDto> {
    await this.containerManager.recordAction(subscriptionId, itemId, ownerUserId, actor, {
      action,
      resourceType: 'compose',
      resourceId: name,
    });

    return { action, resourceType: 'compose', resourceId: name, performedAt: new Date().toISOString() };
  }

  /** Problems of the file are the customer's to solve. */
  private async fileErrors<T>(work: () => T | Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error: unknown) {
      throw composeFileException(error) ?? error;
    }
  }

  private assertName(name: string): string {
    const trimmed = (name ?? '').trim();

    if (!isComposeProjectName(trimmed)) {
      throw new BadRequestException(
        'The project name may use lower-case letters, digits, "-" and "_" (up to 63 characters, starting with a letter or digit)',
      );
    }

    return trimmed;
  }

  private async assertFiles(input: {
    composeYaml?: string;
    env?: string;
  }): Promise<{ composeYaml: string; env: string }> {
    const composeYaml = input.composeYaml ?? '';
    const env = input.env ?? '';

    if (!composeYaml.trim()) {
      throw new BadRequestException('The compose file is empty');
    }

    await this.fileErrors(() => assertComposeFileSizes({ composeYaml, env }));

    return { composeYaml, env };
  }

  /** Docker's own explanation (validation errors, pull failures), trimmed; never host paths beyond what it prints. */
  private reason(stderr: string | undefined, fallback: string): string {
    const text = (stderr ?? '')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .join('\n')
      // Validation runs on a temporary copy: show the file name, not the temporary directory.
      .replace(/\/tmp\/tmp\.[A-Za-z0-9]+\//g, '')
      .slice(-MAX_ERROR_CHARS);

    return text || fallback;
  }
}

export type { ComposeOwner } from '../utils/container-manager-compose.utils';
