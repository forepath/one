import { CONTAINER_RUNTIME, mapGvisorRuntimeForNetwork } from '@agenstra/containers-api';
import type { ContainerCreation } from '@forepath/agenstra/backend/util-contributor-host';
import { Inject, Injectable } from '@nestjs/common';
import type Docker = require('dockerode');

import { CONTAINERS_SETTINGS } from '../constants/containers.settings';
import { MICROVM_GUEST_ROOT } from '../constants/microvm.constants';
import type { ContainersSettings } from '../types/containers-settings.types';
import { toDockerEnvList } from '../utils/agent-environment-file.utils';
import { buildWorkerHardeningHostConfig, microvmHostConfig } from '../utils/container-hardening.utils';
import { isolationRuntimesOf, needsKernelNetworkStack } from '../utils/container-runtime.utils';
import { buildEnvironmentMount } from '../utils/environment-mount.utils';

import { ContainerEnvironmentService } from './container-environment.service';
import { ContainerImagesService } from './container-images.service';

@Injectable()
export class ContainerCreationService {
  constructor(
    @Inject(CONTAINER_RUNTIME) private readonly docker: Docker,
    @Inject(CONTAINERS_SETTINGS.token) private readonly settings: ContainersSettings,
    private readonly images: ContainerImagesService,
    private readonly environment: ContainerEnvironmentService,
  ) {}

  async createContainer(options: ContainerCreation): Promise<string> {
    const {
      image,
      env,
      volumes = [],
      network,
      sharedNetworkContainerId,
      capDrop,
      runtime,
      name,
      labels,
      microvm,
    } = options;
    // Docker rejects port publishing / exposing for containers sharing another network namespace.
    const ports = sharedNetworkContainerId ? [] : (options.ports ?? []);
    // Resolve image: explicit -> env -> default placeholder
    const resolvedImage = image || this.settings.defaultImage;
    const guestRoot = microvm ? MICROVM_GUEST_ROOT : '';
    // Build HostConfig.Binds from volumes
    const binds = volumes.map((v) => `${v.hostPath}:${guestRoot}${v.containerPath}${v.readOnly ? ':ro' : ''}`);
    // Build ExposedPorts and PortBindings from ports
    const exposedPorts: Record<string, Record<string, never>> = {};
    const portBindings: Record<string, Array<{ HostPort?: string; HostIp?: string }>> = {};

    for (const p of ports) {
      const key = `${p.containerPort}/${p.protocol ?? 'tcp'}`;

      exposedPorts[key] = {};

      if (!portBindings[key]) portBindings[key] = [];

      portBindings[key].push({
        HostPort: p.hostPort ? String(p.hostPort) : undefined,
        ...(p.hostIp ? { HostIp: p.hostIp } : {}),
      });
    }

    // Prefer a local image when present. An unconditional pull of a mutable tag (e.g. :latest)
    // would overwrite a locally rebuilt worker with a stale registry image and break the assistant.
    await this.images.ensureImageExists(resolvedImage);

    if (microvm) {
      await this.images.assertMicrovmImage(resolvedImage);
    }

    const envMap = this.environment.sanitizeEnvironment(
      Object.fromEntries(Object.entries(env ?? {}).map(([key, value]) => [key, value == null ? '' : String(value)])),
    );
    // Images implementing the environment-mount contract read agent env from a managed volume, so
    // later env updates only need a restart and secrets stay out of `docker inspect` Config.Env.
    const useEnvironmentMount = await this.environment.imageSupportsEnvironmentMount(resolvedImage);
    const environmentVolumeName = useEnvironmentMount ? await this.environment.createEnvironmentVolume() : undefined;

    try {
      const container = await this.docker.createContainer({
        ...(name ? { name } : {}),
        ...(labels && Object.keys(labels).length ? { Labels: labels } : {}),
        Image: resolvedImage,
        Env: useEnvironmentMount ? undefined : env ? toDockerEnvList(envMap) : undefined,
        ExposedPorts: Object.keys(exposedPorts).length ? exposedPorts : undefined,
        HostConfig: {
          Binds: binds.length ? binds : undefined,
          Mounts: environmentVolumeName ? [buildEnvironmentMount(environmentVolumeName, guestRoot)] : undefined,
          PortBindings: Object.keys(portBindings).length ? portBindings : undefined,
          AutoRemove: false,
          RestartPolicy: {
            Name: 'unless-stopped',
          },
          NetworkMode: sharedNetworkContainerId
            ? `container:${sharedNetworkContainerId}`
            : network
              ? network
              : undefined,
          ...(capDrop?.length ? { CapDrop: capDrop } : {}),
          // no-new-privileges, PidsLimit and optional Memory / NanoCpus limits (AGENT_CONTAINER_* env).
          ...buildWorkerHardeningHostConfig(this.settings),
          ...(runtime
            ? {
                Runtime: mapGvisorRuntimeForNetwork(
                  runtime,
                  needsKernelNetworkStack(sharedNetworkContainerId ? `container:${sharedNetworkContainerId}` : network),
                  isolationRuntimesOf(this.settings),
                ),
              }
            : {}),
          // Last: the launcher's device, capability and runtime set is not negotiable.
          ...(microvm ? microvmHostConfig() : {}),
        },
      });

      if (environmentVolumeName) {
        await this.environment.writeEnvironmentOverlay(container, envMap, guestRoot);
        this.environment.cacheEnvironmentOverlay(container.id as unknown as string, envMap);
      }

      // Start container
      await container.start();

      return container.id as unknown as string;
    } catch (error) {
      if (environmentVolumeName) {
        await this.environment.removeEnvironmentVolumeQuietly(environmentVolumeName);
      }

      throw error;
    }
  }
}
