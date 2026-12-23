import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';

import type { SubscriptionItemEntity } from '../../../entities/subscription-item.entity';
import {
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
import type { ContainerComposeProjectEntity } from '../entities/container-compose-project.entity';
import { ContainerComposeProjectsRepository } from '../repositories/container-compose-projects.repository';
import {
  COMPOSE_FILE_MAX_BYTES,
  COMPOSE_INVALID_EXIT_CODE,
  ENV_FILE_MAX_BYTES,
  composeDeployInput,
  composeDeployScript,
  composeReadScript,
  composeRemoveScript,
  isComposeProjectName,
  managedComposeDirectory,
  parseComposeLsEntry,
  parseComposeReadOutput,
  parseOwnedRefusal,
  setsOwnershipLabel,
  type ComposeDeployOptions,
  type ComposeLocation,
} from '../utils/container-manager-compose.utils';
import { parseJsonArray } from '../utils/container-manager-resources.utils';

import { ContainerManagerService } from './container-manager.service';

const READ_TIMEOUT_MS = 60_000;
/** Pulls and image downloads can take a while. */
const DEPLOY_TIMEOUT_MS = 10 * 60_000;
const MAX_ERROR_CHARS = 2_000;

type Actor = { userId?: string; asAdmin?: boolean; actorUserId?: string };

/** Owner of a project deployed through the module API (another add-on). */
export interface ComposeOwner {
  module: string;
  ref: string;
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
  constructor(
    private readonly containerManager: ContainerManagerService,
    private readonly projects: ContainerComposeProjectsRepository,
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

  async create(
    subscriptionId: string,
    itemId: string,
    input: ContainerManagerComposeSaveDto & { name: string; origin?: string },
    actor: Actor,
  ): Promise<ContainerManagerActionResponseDto> {
    const name = this.assertName(input.name);
    const files = this.assertUserFiles(input);
    const target = await this.containerManager.resolveHostTarget(subscriptionId, itemId, actor);

    if (await this.findLocation(target, name)) {
      throw new ConflictException(`A compose project named ${name} already exists on this host`);
    }

    const directory = managedComposeDirectory(name);
    const location: ComposeLocation = { name, directory, configFiles: [`${directory}/compose.yaml`] };

    await this.deploy(target, location, input, files, 'create', {});
    await this.projects.upsert({
      subscriptionItemId: itemId,
      name,
      directory,
      managed: true,
      composeYaml: files.composeYaml,
      envFile: files.env || null,
      lastDeployedAt: new Date(),
      ownerModule: null,
      ownerRef: null,
      origin: input.origin?.trim() || null,
    });

    return await this.done(subscriptionId, itemId, target.ownerUserId, actor, 'create', name);
  }

  async update(
    subscriptionId: string,
    itemId: string,
    name: string,
    input: ContainerManagerComposeSaveDto,
    actor: Actor,
  ): Promise<ContainerManagerActionResponseDto> {
    const files = this.assertUserFiles(input);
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
    const location = await this.locate(target, this.assertName(name));
    const stored = await this.assertNotOwned(itemId, location.name);
    const result = await this.run(
      target,
      composeRemoveScript(
        location,
        { volumes: options.volumes === true, removeDirectory: stored?.managed === true },
        {},
      ),
      DEPLOY_TIMEOUT_MS,
      'remove the project',
    );

    this.throwIfOwnedRefusal(result);

    if (result.code !== 0) {
      throw new ConflictException(this.reason(result.stderr, 'Docker Compose could not remove the project'));
    }

    await this.projects.delete(itemId, location.name);

    return await this.done(subscriptionId, itemId, target.ownerUserId, actor, 'remove', location.name);
  }

  // ---- Owned projects (module API of another add-on) ----

  /**
   * Creates or updates a project another add-on manages (`/opt/compose/<name>`). Refused when a project of that name
   * exists and belongs to someone else (the Container Manager, the host or another owner).
   */
  async deployOwned(
    target: ComposeHostTarget,
    owner: ComposeOwner,
    input: { name: string; composeYaml: string; env: string } & ComposeDeployOptions,
    actor: Actor = {},
  ): Promise<ContainerManagerActionResponseDto> {
    const checkedOwner = this.assertOwner(owner);
    const name = this.assertName(input.name);
    const files = this.assertFiles(input);
    const stored = await this.projects.findByItemAndName(target.itemId, name);
    const existing = await this.findLocation(target, name);

    if (existing && !this.ownedBy(stored, checkedOwner)) {
      throw new ConflictException(`A compose project named ${name} already exists on this host`);
    }

    if (stored && !existing && !this.ownedBy(stored, checkedOwner)) {
      throw new ConflictException(`A compose project named ${name} is already recorded for this service`);
    }

    const directory = managedComposeDirectory(name);
    const location: ComposeLocation = existing ?? { name, directory, configFiles: [`${directory}/compose.yaml`] };

    if (location.configFiles.length !== 1 || location.directory !== directory) {
      throw new ConflictException(`Compose project ${name} is not in ${directory}`);
    }

    await this.deploy(target, location, input, files, existing ? 'update' : 'create', {
      allowedOwner: checkedOwner.module,
    });
    await this.projects.upsert({
      subscriptionItemId: target.itemId,
      name,
      directory,
      managed: true,
      composeYaml: files.composeYaml,
      envFile: files.env || null,
      lastDeployedAt: new Date(),
      ownerModule: checkedOwner.module,
      ownerRef: checkedOwner.ref,
      origin: null,
    });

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
      allowedOwner: checkedOwner.module,
    });
    await this.projects.markDeployed(target.itemId, location.name, new Date());

    return await this.done(target.subscriptionId, target.itemId, target.ownerUserId, actor, 'redeploy', location.name);
  }

  /**
   * Removes an owned project (`down`, volumes optional, directory removed). A project that is already gone from the
   * host only loses its stored row.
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

    const location = await this.findLocation(target, projectName);

    if (location) {
      const result = await this.run(
        target,
        composeRemoveScript(
          location,
          { volumes: options.volumes === true, removeDirectory: true },
          { allowedOwner: checkedOwner.module },
        ),
        DEPLOY_TIMEOUT_MS,
        'remove the project',
      );

      this.throwIfOwnedRefusal(result);

      if (result.code !== 0) {
        throw new ConflictException(this.reason(result.stderr, 'Docker Compose could not remove the project'));
      }
    }

    await this.projects.delete(target.itemId, projectName);

    return await this.done(target.subscriptionId, target.itemId, target.ownerUserId, actor, 'remove', projectName);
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
  private assertUserFiles(input: ContainerManagerComposeSaveDto): { composeYaml: string; env: string } {
    const files = this.assertFiles(input);

    if (setsOwnershipLabel(files.composeYaml) || setsOwnershipLabel(files.env)) {
      throw new BadRequestException('The io.decabill.owner labels are reserved for add-ons that manage a project');
    }

    return files;
  }

  private async deploy(
    target: { item: SubscriptionItemEntity },
    location: ComposeLocation,
    options: ComposeDeployOptions,
    files: { composeYaml: string; env: string } | undefined,
    action: string,
    guard: { allowedOwner?: string },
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

    if (result.code !== 0) {
      throw new ConflictException(this.reason(result.stderr, 'Docker Compose could not deploy the project'));
    }
  }

  private async locate(target: { item: SubscriptionItemEntity }, name: string): Promise<ComposeLocation> {
    const location = await this.findLocation(target, name);

    if (!location) {
      throw new NotFoundException(`Compose project ${name} not found on this host`);
    }

    return location;
  }

  private async findLocation(target: { item: SubscriptionItemEntity }, name: string): Promise<ComposeLocation | null> {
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
        return parseComposeLsEntry(entry);
      }
    }

    return null;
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

  private assertName(name: string): string {
    const trimmed = (name ?? '').trim();

    if (!isComposeProjectName(trimmed)) {
      throw new BadRequestException(
        'The project name may use lower-case letters, digits, "-" and "_" (up to 63 characters, starting with a letter or digit)',
      );
    }

    return trimmed;
  }

  private assertFiles(input: { composeYaml?: string; env?: string }): { composeYaml: string; env: string } {
    const composeYaml = input.composeYaml ?? '';
    const env = input.env ?? '';

    if (!composeYaml.trim()) {
      throw new BadRequestException('The compose file is empty');
    }

    if (Buffer.byteLength(composeYaml) > COMPOSE_FILE_MAX_BYTES || Buffer.byteLength(env) > ENV_FILE_MAX_BYTES) {
      throw new BadRequestException('The compose file (128 KiB) or .env (64 KiB) is too large');
    }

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
