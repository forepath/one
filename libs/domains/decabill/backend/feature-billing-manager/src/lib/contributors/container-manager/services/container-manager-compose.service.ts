import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';

import { SshExecutorService } from '../../../services/ssh-executor.service';
import type { ContainerManagerComposeSaveDto } from '../dto/container-manager-compose.dto';
import type { ContainerManagerActionResponseDto, ContainerManagerComposeFilesDto } from '../dto/container-manager.dto';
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
  type ComposeDeployOptions,
  type ComposeLocation,
} from '../utils/container-manager-compose.utils';
import { parseJsonArray } from '../utils/container-manager-resources.utils';

import { ContainerManagerService } from './container-manager.service';

const SSH_PORT = 22;
const SSH_USER = 'root';
const READ_TIMEOUT_MS = 60_000;
/** Pulls and image downloads can take a while. */
const DEPLOY_TIMEOUT_MS = 10 * 60_000;
const MAX_ERROR_CHARS = 2_000;

type Actor = { userId?: string; asAdmin?: boolean; actorUserId?: string };

/**
 * Compose projects of a service: read, create (`/opt/compose/<name>`), update and redeploy (validate, optional pull,
 * `up -d`) and remove (`down`, volumes optional). Files are written over SSH; the last applied compose file and `.env`
 * are stored encrypted. Every change is audited and published as `addon.action_performed` (no file contents).
 */
@Injectable()
export class ContainerManagerComposeService {
  constructor(
    private readonly containerManager: ContainerManagerService,
    private readonly sshExecutor: SshExecutorService,
    private readonly projects: ContainerComposeProjectsRepository,
  ) {}

  async getFiles(
    subscriptionId: string,
    itemId: string,
    name: string,
    actor: Actor,
  ): Promise<ContainerManagerComposeFilesDto> {
    const target = await this.containerManager.resolveSshTarget(subscriptionId, itemId, actor);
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
    };
  }

  async create(
    subscriptionId: string,
    itemId: string,
    input: ContainerManagerComposeSaveDto & { name: string },
    actor: Actor,
  ): Promise<ContainerManagerActionResponseDto> {
    const name = this.assertName(input.name);
    const files = this.assertFiles(input);
    const target = await this.containerManager.resolveSshTarget(subscriptionId, itemId, actor);

    if (await this.findLocation(target, name)) {
      throw new ConflictException(`A compose project named ${name} already exists on this host`);
    }

    const directory = managedComposeDirectory(name);
    const location: ComposeLocation = { name, directory, configFiles: [`${directory}/compose.yaml`] };

    await this.deploy(target, location, input, files, 'create');
    await this.projects.upsert({
      subscriptionItemId: itemId,
      name,
      directory,
      managed: true,
      composeYaml: files.composeYaml,
      envFile: files.env || null,
      lastDeployedAt: new Date(),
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
    const files = this.assertFiles(input);
    const target = await this.containerManager.resolveSshTarget(subscriptionId, itemId, actor);
    const location = await this.locate(target, this.assertName(name));

    if (location.configFiles.length !== 1) {
      throw new BadRequestException('Projects started with several compose files cannot be edited here');
    }

    await this.deploy(target, location, input, files, 'update');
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
    const target = await this.containerManager.resolveSshTarget(subscriptionId, itemId, actor);
    const location = await this.locate(target, this.assertName(name));

    await this.deploy(target, location, { ...options, forceRecreate: true }, undefined, 'redeploy');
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
    const target = await this.containerManager.resolveSshTarget(subscriptionId, itemId, actor);
    const location = await this.locate(target, this.assertName(name));
    const stored = await this.projects.findByItemAndName(itemId, location.name);
    const result = await this.run(
      target,
      composeRemoveScript(location, { volumes: options.volumes === true, removeDirectory: stored?.managed === true }),
      DEPLOY_TIMEOUT_MS,
      'remove the project',
    );

    if (result.code !== 0) {
      throw new ConflictException(this.reason(result.stderr, 'Docker Compose could not remove the project'));
    }

    await this.projects.delete(itemId, location.name);

    return await this.done(subscriptionId, itemId, target.ownerUserId, actor, 'remove', location.name);
  }

  // ---- Internals ----

  private async deploy(
    target: { item: { id: string }; host: string; privateKey: string },
    location: ComposeLocation,
    options: ComposeDeployOptions,
    files: { composeYaml: string; env: string } | undefined,
    action: string,
  ): Promise<void> {
    // File contents go to the script's stdin, never into the command line.
    const result = await this.run(
      target,
      composeDeployScript(location, options, files !== undefined),
      DEPLOY_TIMEOUT_MS,
      `${action} the project`,
      files ? composeDeployInput(files) : undefined,
    );

    if (result.code === COMPOSE_INVALID_EXIT_CODE) {
      throw new BadRequestException(this.reason(result.stderr, 'The compose file is not valid'));
    }

    if (result.code !== 0) {
      throw new ConflictException(this.reason(result.stderr, 'Docker Compose could not deploy the project'));
    }
  }

  private async locate(
    target: { item: { id: string }; host: string; privateKey: string },
    name: string,
  ): Promise<ComposeLocation> {
    const location = await this.findLocation(target, name);

    if (!location) {
      throw new NotFoundException(`Compose project ${name} not found on this host`);
    }

    return location;
  }

  private async findLocation(
    target: { item: { id: string }; host: string; privateKey: string },
    name: string,
  ): Promise<ComposeLocation | null> {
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
    target: { item: { id: string }; host: string; privateKey: string },
    command: string,
    timeoutMs: number,
    what: string,
    input?: string,
  ) {
    await this.sshExecutor.waitUntilReachable(target.host, SSH_PORT, { timeoutMs: READ_TIMEOUT_MS });

    try {
      return await this.sshExecutor.exec(target.host, SSH_PORT, SSH_USER, target.privateKey, command, {
        commandTimeoutMs: timeoutMs,
        subscriptionItemId: target.item.id,
        ...(input !== undefined ? { input } : {}),
      });
    } catch {
      throw new BadRequestException(`Could not ${what} over SSH`);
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

  private assertFiles(input: ContainerManagerComposeSaveDto): { composeYaml: string; env: string } {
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
