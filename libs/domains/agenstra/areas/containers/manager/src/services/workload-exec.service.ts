import { CONTAINER_RUNTIME } from '@agenstra/containers-api';
import { toMicrovmExecOptions } from '@forepath/agenstra/backend/util-microvm-bridge';
import { Inject, Injectable } from '@nestjs/common';
import type Docker = require('dockerode');

import { guestRootForLabels } from '../utils/environment-mount.utils';

const MICROVM_CONTAINER_CACHE_SIZE = 2048;

@Injectable()
export class WorkloadExecService {
  /** A container is a virtual machine for all its life, so the answer never gets old. */
  private readonly microvmContainerCache = new Map<string, boolean>();

  constructor(@Inject(CONTAINER_RUNTIME) private readonly docker: Docker) {}

  /**
   * Every `docker exec` of the manager goes through here: for microVM workers the command runs inside the guest
   * through the image's bridge client (`vm-exec`, as the unprivileged VMM user of the launcher), so exec
   * semantics (user, env, exit status, streams) stay those of the workload, not of the launcher.
   */
  async createExec(container: Docker.Container, options: Docker.ExecCreateOptions): Promise<Docker.Exec> {
    // Only a missing container falls through (the exec then fails like before); any other inspect error must not
    // run a command in a microVM launcher instead of its guest.
    const microvm = await this.isMicrovmContainer(container.id as unknown as string).catch((error: unknown) => {
      if ((error as { statusCode?: number }).statusCode === 404) {
        return false;
      }

      throw error;
    });

    return container.exec(microvm ? toMicrovmExecOptions(options) : options);
  }

  /**
   * Inspect an exec until Docker reports it finished (the output stream can end before the exit code is set).
   * Bounded to ~5s; callers decide how to treat a still-unknown exit code.
   */
  async inspectExecUntilExited(exec: Docker.Exec): Promise<Docker.ExecInspectInfo> {
    let execInfo = await exec.inspect();

    for (let attempt = 0; (execInfo.Running || execInfo.ExitCode === null) && attempt < 50; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 100));
      execInfo = await exec.inspect();
    }

    return execInfo;
  }

  /** Whether a container is a microVM worker (cached per container id; it never changes for a container). */
  private async isMicrovmContainer(containerId: string): Promise<boolean> {
    const cached = this.microvmContainerCache.get(containerId);

    if (cached !== undefined) {
      return cached;
    }

    const inspectInfo = await this.docker.getContainer(containerId).inspect();
    const microvm = guestRootForLabels(inspectInfo.Config?.Labels) !== '';

    if (this.microvmContainerCache.size >= MICROVM_CONTAINER_CACHE_SIZE) {
      this.microvmContainerCache.clear();
    }

    this.microvmContainerCache.set(containerId, microvm);

    return microvm;
  }
}
