import { PassThrough } from 'stream';

import { CONTAINER_RUNTIME } from '@agenstra/containers-api';
import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type Docker = require('dockerode');

import { CONTAINERS_SETTINGS } from '../constants/containers.settings';
import type { ContainersSettings } from '../types/containers-settings.types';

import { ContainerEnvironmentService } from './container-environment.service';
import { WorkloadExecService } from './workload-exec.service';

@Injectable()
export class ContainerAddressesService {
  private readonly logger = new Logger(ContainerAddressesService.name);

  constructor(
    @Inject(CONTAINER_RUNTIME) private readonly docker: Docker,
    @Inject(CONTAINERS_SETTINGS.token) private readonly settings: ContainersSettings,
    private readonly workloads: WorkloadExecService,
    private readonly environment: ContainerEnvironmentService,
  ) {}

  /**
   * Resolve the container user's home directory (for tilde expansion in provider config paths).
   * @param containerId - Docker container ID
   * @returns Trimmed HOME path, or `/home/agenstra` when empty
   */
  async getContainerHomeDirectory(containerId: string): Promise<string> {
    try {
      const container = this.docker.getContainer(containerId);

      try {
        await container.inspect();
      } catch (error: unknown) {
        const dockerError = error as { statusCode?: number };

        if (dockerError.statusCode === 404) {
          throw new NotFoundException(`Container with ID '${containerId}' not found`);
        }

        throw error;
      }

      const exec = await this.workloads.createExec(container, {
        ...(await this.environment.getExecEnvironmentOptions(containerId, 'agenstra')),
        Cmd: ['sh', '-c', 'printf %s "${HOME:-/home/agenstra}"'],
        AttachStdin: false,
        AttachStdout: true,
        AttachStderr: true,
        Tty: false,
        User: 'agenstra',
      });
      const stream = (await exec.start({
        hijack: true,
        stdin: false,
      })) as NodeJS.ReadWriteStream;
      const stdoutStream = new PassThrough();
      const stderrStream = new PassThrough();
      let stdoutData = '';

      container.modem.demuxStream(stream, stdoutStream, stderrStream);
      stdoutStream.on('data', (chunk: Buffer) => {
        stdoutData += chunk.toString('utf8');
      });

      const output = await new Promise<string>((resolve, reject) => {
        let resolved = false;
        const resolveOnce = (v: string): void => {
          if (!resolved) {
            resolved = true;
            clearTimeout(fallbackTimeout);
            resolve(v);
          }
        };
        const rejectOnce = (err: unknown): void => {
          if (!resolved) {
            resolved = true;
            clearTimeout(fallbackTimeout);
            reject(err);
          }
        };

        stream.on('end', () => {
          stdoutStream.end();
          stderrStream.end();
          resolveOnce(stdoutData);
        });
        stream.on('close', () => {
          if (!resolved) {
            stdoutStream.end();
            stderrStream.end();
            resolveOnce(stdoutData);
          }
        });
        stream.on('error', (err: unknown) => {
          stdoutStream.end();
          stderrStream.end();
          rejectOnce(err);
        });
        // Fallback safety; cleared once the stream settles
        const fallbackTimeout = setTimeout(() => {
          if (!resolved) {
            stdoutStream.end();
            stderrStream.end();
            resolveOnce(stdoutData);
          }
        }, 60000);
      });
      const home = output.trim() || '/home/agenstra';

      return home;
    } catch (error: unknown) {
      if (error instanceof NotFoundException) {
        throw error;
      }

      const err = error as { message?: string; stack?: string };

      this.logger.error(`Error resolving HOME in container: ${err.message}`, err.stack);
      throw error;
    }
  }

  /**
   * Resolve an HTTP base URL for a container TCP port.
   *
   * Order of preference:
   * 1. IP on `AGENT_DOCKER_NETWORK` (manager and workers share this bridge)
   * 2. Published host port via `DOCKER_HOST_GATEWAY` / loopback (local/dev without shared network)
   * 3. Any attached Docker network IP
   * 4. Legacy top-level bridge IP
   *
   * Preferring the agent network first avoids picking a secondary Docker network IP that the
   * manager cannot route to after `createNetwork` attaches the worker to a second network.
   */
  async resolveContainerHttpBaseUrl(containerId: string, containerPort: number, depth = 0): Promise<string> {
    const container = this.docker.getContainer(containerId);
    let inspectInfo: Docker.ContainerInspectInfo;

    try {
      inspectInfo = await container.inspect();
    } catch (error: unknown) {
      const err = error as { statusCode?: number };

      if (err.statusCode === 404) {
        throw new NotFoundException(`Container with ID '${containerId}' not found`);
      }

      throw error;
    }

    // Agents behind an egress guard share the guard's network namespace: their listeners are
    // reachable on the guard's IP / published ports.
    const networkMode = inspectInfo.HostConfig?.NetworkMode ?? '';

    if (networkMode.startsWith('container:') && depth === 0) {
      return await this.resolveContainerHttpBaseUrl(networkMode.slice('container:'.length), containerPort, depth + 1);
    }

    const networks = inspectInfo.NetworkSettings?.Networks || {};
    const preferredNetwork = this.settings.network;

    if (preferredNetwork) {
      const preferredIp = networks[preferredNetwork]?.IPAddress;

      if (preferredIp) {
        return `http://${preferredIp}:${containerPort}`;
      }
    }

    const portKey = `${containerPort}/tcp`;
    const bindings = inspectInfo.NetworkSettings?.Ports?.[portKey];
    const hostPort = bindings?.[0]?.HostPort;
    const gatewayHost = this.settings.hostGateway;

    if (hostPort) {
      return `http://${gatewayHost}:${hostPort}`;
    }

    for (const network of Object.values(networks)) {
      const ip = network?.IPAddress;

      if (ip) {
        return `http://${ip}:${containerPort}`;
      }
    }

    // Top-level IPAddress is only reported by Docker daemons older than API 1.44 (dropped from @types/dockerode 4).
    const bridgeIp = (inspectInfo.NetworkSettings as { IPAddress?: string } | undefined)?.IPAddress;

    if (bridgeIp) {
      return `http://${bridgeIp}:${containerPort}`;
    }

    throw new Error(`Unable to resolve HTTP endpoint for container ${containerId} port ${containerPort}`);
  }
}
