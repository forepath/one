import { CONTAINER_RUNTIME } from '@agenstra/containers-api';
import { Inject, Injectable } from '@nestjs/common';
import type Docker = require('dockerode');

import type { DockerHostInfo } from '../types/isolation-probes.types';

@Injectable()
export class ContainerHostService {
  constructor(@Inject(CONTAINER_RUNTIME) private readonly docker: Docker) {}

  /**
   * Docker daemon facts relevant for container isolation (registered runtimes, versions).
   */
  async getDockerHostInfo(): Promise<DockerHostInfo> {
    const info = (await this.docker.info()) as {
      ServerVersion?: string;
      KernelVersion?: string;
      DefaultRuntime?: string;
      Runtimes?: Record<string, { path?: string; runtimeType?: string; runtimeArgs?: unknown } | null>;
    };
    const runtimes: Record<string, string | null> = {};
    const runtimeArgs: Record<string, string[] | null> = {};

    for (const [name, definition] of Object.entries(info.Runtimes ?? {})) {
      runtimes[name] = definition?.path ?? definition?.runtimeType ?? null;

      if (!definition?.path && definition?.runtimeType) {
        continue;
      }

      runtimeArgs[name] = Array.isArray(definition?.runtimeArgs)
        ? definition.runtimeArgs.filter((arg): arg is string => typeof arg === 'string')
        : null;
    }

    return {
      serverVersion: info.ServerVersion ?? null,
      kernelVersion: info.KernelVersion ?? null,
      defaultRuntime: info.DefaultRuntime ?? null,
      runtimes,
      runtimeArgs,
    };
  }
}
