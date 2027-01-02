import { AGENT_WORKER_LABEL, CONTAINER_RUNTIME, mapGvisorRuntimeForNetwork } from '@agenstra/containers-api';
import type { ContainerUpdate, EnvironmentApplyStrategy } from '@forepath/agenstra/backend/util-contributor-host';
import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type Docker = require('dockerode');

import { AGENT_ENVIRONMENT_MOUNT_TARGET } from '../constants/agent-environment.constants';
import { CONTAINERS_SETTINGS } from '../constants/containers.settings';
import { MICROVM_GUEST_ROOT } from '../constants/microvm.constants';
import { WORKSPACE_CONTEXT_BIND_SOURCE, WORKSPACE_CONTEXT_BIND_TARGET } from '../constants/workspace-context.constants';
import type { ContainersSettings } from '../types/containers-settings.types';
import { parseDockerEnvList, toDockerEnvList } from '../utils/agent-environment-file.utils';
import { buildWorkerHardeningHostConfig } from '../utils/container-hardening.utils';
import { hasRuntimeMismatch, isolationRuntimesOf, needsKernelNetworkStack } from '../utils/container-runtime.utils';
import {
  buildEnvironmentMount,
  findEnvironmentMount,
  guestRootForLabels,
  isEnvironmentMountTarget,
  labelsSupportEnvironmentMount,
} from '../utils/environment-mount.utils';

import { ContainerEnvironmentService } from './container-environment.service';
import { ContainerImagesService } from './container-images.service';

@Injectable()
export class ContainerUpdateService {
  private readonly logger = new Logger(ContainerUpdateService.name);

  /** One change after the other for each container. */
  private readonly environmentLocks = new Map<string, Promise<unknown>>();

  constructor(
    @Inject(CONTAINER_RUNTIME) private readonly docker: Docker,
    @Inject(CONTAINERS_SETTINGS.token) private readonly settings: ContainersSettings,
    private readonly environment: ContainerEnvironmentService,
    private readonly images: ContainerImagesService,
  ) {}

  /**
   * How {@link updateContainer} will apply environment changes to a container:
   * - `restart`: the container mounts the managed environment volume and its image implements the
   *   environment-mount contract, so the env file is rewritten and the container restarted in place
   *   (same container ID, writable layer preserved).
   * - `recreate`: legacy container (or custom image without the contract). It is recreated once;
   *   if the image supports the contract it is migrated to the mounted environment.
   * - A container whose runtime differs from `expectedRuntime` (its isolation level) is recreated.
   * @throws NotFoundException if container is not found
   */
  async getEnvironmentApplyStrategy(containerId: string, expectedRuntime?: string): Promise<EnvironmentApplyStrategy> {
    const inspectInfo = await this.inspectContainerOrThrow(containerId);
    const sharesNamespace = needsKernelNetworkStack(inspectInfo.HostConfig?.NetworkMode);

    // A runtime change cannot be applied in place (see updateContainer): the container is recreated.
    if (
      expectedRuntime &&
      hasRuntimeMismatch(
        inspectInfo,
        mapGvisorRuntimeForNetwork(expectedRuntime, sharesNamespace, isolationRuntimesOf(this.settings)),
      )
    ) {
      return 'recreate';
    }

    return this.resolveEnvironmentApplyStrategy(inspectInfo);
  }

  /**
   * Update a Docker container's environment variables.
   * Containers using the managed environment volume are restarted in place (never deleted): the
   * env file is rewritten and the entrypoint exports it on start. Legacy containers are recreated
   * once and, when the image supports it, migrated to the managed environment volume.
   * @param containerId - The ID of the container to update
   * @param options - Options for updating the container
   * @param options.env - Environment variables to set; `undefined` values remove the key
   * @returns The container ID (unchanged on restart, new ID when the container was recreated)
   * @throws NotFoundException if container is not found
   */
  async updateContainer(containerId: string, options: ContainerUpdate): Promise<string> {
    const { env, sharedNetworkContainerId, capDrop, runtime } = options;

    try {
      const inspectInfo = await this.inspectContainerOrThrow(containerId);
      const currentlySharesNamespace = needsKernelNetworkStack(inspectInfo.HostConfig?.NetworkMode);
      const runtimeMismatch = hasRuntimeMismatch(
        inspectInfo,
        runtime
          ? mapGvisorRuntimeForNetwork(runtime, currentlySharesNamespace, isolationRuntimesOf(this.settings))
          : undefined,
      );

      if (sharedNetworkContainerId) {
        return await this.withEnvironmentLock(inspectInfo.Id, () =>
          this.recreateWithUpdatedEnvironment(
            containerId,
            inspectInfo,
            env,
            { sharedNetworkContainerId, capDrop },
            runtime,
          ),
        );
      }

      // A runtime change cannot be applied in place (HostConfig.Runtime is immutable): recreate.
      if (!runtimeMismatch && this.resolveEnvironmentApplyStrategy(inspectInfo) === 'restart') {
        return await this.withEnvironmentLock(inspectInfo.Id, () =>
          this.restartWithUpdatedEnvironment(containerId, inspectInfo, env),
        );
      }

      return await this.withEnvironmentLock(inspectInfo.Id, () =>
        this.recreateWithUpdatedEnvironment(containerId, inspectInfo, env, undefined, runtime),
      );
    } catch (error: unknown) {
      if (error instanceof NotFoundException) {
        throw error;
      }

      const err = error as { message?: string; stack?: string };

      this.logger.error(`Error updating container: ${err.message}`, err.stack);
      throw error;
    }
  }

  private async restartWithUpdatedEnvironment(
    containerId: string,
    inspectInfo: Docker.ContainerInspectInfo,
    env: Record<string, string | undefined> | undefined,
  ): Promise<string> {
    const container = this.docker.getContainer(containerId);
    const guestRoot = guestRootForLabels(inspectInfo.Config?.Labels);
    const overlay = this.environment.mergeEnvironment(
      await this.environment.readEnvironmentOverlay(container, guestRoot),
      env,
    );

    this.environment.invalidateEnvironmentOverlayCache(containerId);
    await this.environment.writeEnvironmentOverlay(container, overlay, guestRoot);
    this.environment.cacheEnvironmentOverlay(containerId, overlay);

    try {
      await container.restart();
    } catch (error: unknown) {
      const restartError = error as { statusCode?: number };

      if (restartError.statusCode !== 409) {
        throw error;
      }

      await container.start();
    }

    this.logger.log(`Applied environment update to container ${containerId} (restarted in place)`);

    return containerId;
  }

  private async recreateWithUpdatedEnvironment(
    containerId: string,
    inspectInfo: Docker.ContainerInspectInfo,
    env: Record<string, string | undefined> | undefined,
    topology?: { sharedNetworkContainerId: string; capDrop?: string[] },
    runtime?: string,
  ): Promise<string> {
    const container = this.docker.getContainer(containerId);
    const existingEnvironmentMount = findEnvironmentMount(inspectInfo);
    const existingOverlay = existingEnvironmentMount
      ? await this.environment.readEnvironmentOverlay(container, guestRootForLabels(inspectInfo.Config?.Labels))
      : {};
    // Existing Config.Env values are carried over verbatim (no re-encoding on every update).
    const mergedEnv = this.environment.mergeEnvironment(
      { ...parseDockerEnvList(inspectInfo.Config?.Env), ...existingOverlay },
      env,
    );
    const containerName = inspectInfo.Name.startsWith('/') ? inspectInfo.Name.slice(1) : inspectInfo.Name;
    const image = inspectInfo.Config?.Image || inspectInfo.Image;
    const inspectedHostConfig = inspectInfo.HostConfig || {};
    const targetNetworkMode = topology
      ? `container:${topology.sharedNetworkContainerId}`
      : (inspectedHostConfig.NetworkMode ?? undefined);
    const sharesNetworkNamespace = typeof targetNetworkMode === 'string' && targetNetworkMode.startsWith('container:');
    // Joining a shared namespace: ports / DNS / hosts belong to the namespace owner (Docker rejects them here).
    const hostConfig: Docker.HostConfig = sharesNetworkNamespace
      ? {
          ...inspectedHostConfig,
          NetworkMode: targetNetworkMode,
          PortBindings: undefined,
          PublishAllPorts: false,
          Dns: undefined,
          DnsOptions: undefined,
          DnsSearch: undefined,
          ExtraHosts: undefined,
          ...(topology?.capDrop?.length
            ? { CapDrop: [...new Set([...(inspectedHostConfig.CapDrop ?? []), ...topology.capDrop])] }
            : {}),
        }
      : inspectedHostConfig;
    const kernelNetworkStack = needsKernelNetworkStack(targetNetworkMode);
    const resolvedRuntime = this.resolveTargetRuntime(inspectInfo, runtime, kernelNetworkStack);
    const targetRuntime = resolvedRuntime
      ? mapGvisorRuntimeForNetwork(resolvedRuntime, kernelNetworkStack, isolationRuntimesOf(this.settings))
      : undefined;
    const exposedPorts = sharesNetworkNamespace ? {} : inspectInfo.Config?.ExposedPorts || {};
    const labels = inspectInfo.Config?.Labels || {};
    const networkSettings = inspectInfo.NetworkSettings;
    const mounts = inspectInfo.Mounts || [];

    // Ensure the image exists before touching the current container.
    await this.images.ensureImageExists(image);

    const imageInfo = await this.docker.getImage(image).inspect();
    const migrateToEnvironmentMount = labelsSupportEnvironmentMount(imageInfo.Config?.Labels);
    // MicroVM workers keep the workload filesystem (volumes, environment file) below the guest root.
    const guestRoot = guestRootForLabels(imageInfo.Config?.Labels);
    let containerEnv: string[];
    let overlay: Record<string, string> | undefined;

    if (migrateToEnvironmentMount) {
      // Image defaults stay in Config.Env; everything else moves into the managed env file.
      const imageEnv = parseDockerEnvList(imageInfo.Config?.Env);
      const migratedOverlay = Object.fromEntries(
        Object.entries(mergedEnv).filter(([key, value]) => imageEnv[key] !== value),
      );

      overlay = migratedOverlay;
      containerEnv = toDockerEnvList(
        Object.fromEntries(Object.entries(imageEnv).filter(([key]) => key in mergedEnv && !(key in migratedOverlay))),
      );
    } else {
      containerEnv = toDockerEnvList(mergedEnv);
    }

    const otherMounts = ((hostConfig as { Mounts?: Docker.MountSettings[] }).Mounts ?? []).filter(
      (mount) => !isEnvironmentMountTarget(mount.Target),
    );
    const mountTargets = new Set([
      AGENT_ENVIRONMENT_MOUNT_TARGET,
      `${MICROVM_GUEST_ROOT}${AGENT_ENVIRONMENT_MOUNT_TARGET}`,
      ...otherMounts.map((mount) => mount.Target),
    ]);
    // Build volume binds from mounts; entries declared via HostConfig.Mounts (incl. the managed
    // environment volume) are re-attached through Mounts to avoid duplicate mount points.
    const binds = mounts
      .map((mount) => {
        if (mountTargets.has(mount.Destination)) {
          return null;
        }

        if (mount.Type === 'bind' || mount.Type === 'volume') {
          const source = mount.Type === 'volume' && mount.Name ? mount.Name : mount.Source;
          const readOnly = mount.RW === false ? ':ro' : '';

          return `${source}:${mount.Destination}${readOnly}`;
        }

        return null;
      })
      .filter((bind): bind is string => bind !== null);
    const workspaceContextTarget = `${guestRoot}${WORKSPACE_CONTEXT_BIND_TARGET}`;
    const hasWorkspaceContextBind = mounts.some(
      (mount) => mount.Source === WORKSPACE_CONTEXT_BIND_SOURCE && mount.Destination === workspaceContextTarget,
    );

    if (!hasWorkspaceContextBind) {
      binds.push(`${WORKSPACE_CONTEXT_BIND_SOURCE}:${workspaceContextTarget}:ro`);
    }

    const reusedVolumeName = existingEnvironmentMount?.Name;
    const environmentVolumeName = migrateToEnvironmentMount
      ? (reusedVolumeName ?? (await this.environment.createEnvironmentVolume()))
      : undefined;
    const hostMounts = environmentVolumeName
      ? [...otherMounts, buildEnvironmentMount(environmentVolumeName, guestRoot)]
      : otherMounts;
    let newContainer: Docker.Container | undefined;
    let previousStopped = false;

    try {
      // Create the replacement (unnamed) and seed its env file before the old container is removed,
      // so a failure here leaves the current container untouched.
      newContainer = await this.docker.createContainer({
        Image: image,
        Env: containerEnv,
        ExposedPorts: Object.keys(exposedPorts).length ? exposedPorts : undefined,
        HostConfig: {
          ...hostConfig,
          // Workers created before the hardening defaults gain them on their next recreate.
          ...(labels[AGENT_WORKER_LABEL] === '1' ? buildWorkerHardeningHostConfig(this.settings, hostConfig) : {}),
          Binds: binds.length ? binds : undefined,
          Mounts: hostMounts.length ? hostMounts : undefined,
          AutoRemove: hostConfig.AutoRemove ?? false,
          ...(targetRuntime ? { Runtime: targetRuntime } : {}),
        },
        Labels: Object.keys(labels).length ? labels : undefined,
      });

      if (overlay) {
        await this.environment.writeEnvironmentOverlay(newContainer, overlay, guestRoot);
      }

      // Stop and remove the current container; already stopped (304) / gone (404) is fine.
      try {
        await container.stop();
        previousStopped = inspectInfo.State?.Running === true;
      } catch (stopError: unknown) {
        const err = stopError as { statusCode?: number };

        if (err.statusCode !== 304 && err.statusCode !== 404) {
          throw stopError;
        }
      }

      try {
        await container.remove({ force: true });
      } catch (removeError: unknown) {
        const err = removeError as { statusCode?: number };

        if (err.statusCode !== 404) {
          throw removeError;
        }
      }
    } catch (error) {
      // The current container is still in place (or already gone): discard the unused replacement.
      if (previousStopped) {
        await container.start().catch(() => undefined);
      }

      if (newContainer) {
        await newContainer.remove({ force: true }).catch(() => undefined);
      }

      if (environmentVolumeName && environmentVolumeName !== reusedVolumeName) {
        await this.environment.removeEnvironmentVolumeQuietly(environmentVolumeName);
      }

      throw error;
    }

    this.environment.invalidateEnvironmentOverlayCache(containerId);

    if (existingEnvironmentMount?.Name && existingEnvironmentMount.Name !== environmentVolumeName) {
      await this.environment.removeEnvironmentVolumeQuietly(existingEnvironmentMount.Name);
    }

    await newContainer.rename({ name: containerName });

    // Reconnect to networks if the container was connected to any (never for a shared namespace:
    // the namespace owner — e.g. the egress guard — holds the network attachments).
    const networks = sharesNetworkNamespace ? undefined : networkSettings?.Networks;

    if (networks) {
      for (const networkName of Object.keys(networks)) {
        try {
          const network = this.docker.getNetwork(networkName);

          await network.connect({ Container: newContainer.id });
        } catch (networkError: unknown) {
          // Log but don't fail if network connection fails (network might not exist)
          this.logger.warn(`Failed to connect container to network ${networkName}: ${(networkError as Error).message}`);
        }
      }
    }

    // Start the new container
    await newContainer.start();

    const newContainerId = newContainer.id as unknown as string;

    if (overlay) {
      this.environment.cacheEnvironmentOverlay(newContainerId, overlay);
    }

    this.logger.log(
      `Successfully updated container ${containerId} (recreated as ${newContainerId}${
        migrateToEnvironmentMount ? ', migrated to managed environment volume' : ''
      })`,
    );

    return newContainerId;
  }

  /**
   * Runtime a recreated container must use: the expected (persisted) runtime wins; otherwise the
   * current container's runtime is carried over so recreation never changes the isolation level.
   */
  private resolveTargetRuntime(
    inspectInfo: Docker.ContainerInspectInfo,
    expected?: string,
    sharesNetworkNamespace = false,
  ): string | undefined {
    const current = (inspectInfo.HostConfig as { Runtime?: string } | undefined)?.Runtime || undefined;

    if (
      expected &&
      current &&
      current !== mapGvisorRuntimeForNetwork(expected, sharesNetworkNamespace, isolationRuntimesOf(this.settings))
    ) {
      this.logger.warn(
        `Container ${inspectInfo.Id} runs on runtime '${current}' but its environment expects '${expected}'; recreating on '${expected}'`,
      );
    }

    return expected || current;
  }

  private async inspectContainerOrThrow(containerId: string): Promise<Docker.ContainerInspectInfo> {
    try {
      return await this.docker.getContainer(containerId).inspect();
    } catch (inspectError: unknown) {
      const err = inspectError as { statusCode?: number };

      if (err.statusCode === 404) {
        throw new NotFoundException(`Container with ID '${containerId}' not found`);
      }

      throw inspectError;
    }
  }

  private resolveEnvironmentApplyStrategy(inspectInfo: Docker.ContainerInspectInfo): EnvironmentApplyStrategy {
    return labelsSupportEnvironmentMount(inspectInfo.Config?.Labels) && findEnvironmentMount(inspectInfo)
      ? 'restart'
      : 'recreate';
  }

  private async withEnvironmentLock<T>(containerId: string, task: () => Promise<T>): Promise<T> {
    const previous = this.environmentLocks.get(containerId) ?? Promise.resolve();
    const run = previous.catch(() => undefined).then(task);
    const tail = run.catch(() => undefined);

    this.environmentLocks.set(containerId, tail);

    try {
      return await run;
    } finally {
      if (this.environmentLocks.get(containerId) === tail) {
        this.environmentLocks.delete(containerId);
      }
    }
  }
}
