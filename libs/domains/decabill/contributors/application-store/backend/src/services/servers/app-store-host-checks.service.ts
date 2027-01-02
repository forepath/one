import {
  CONTAINER_MANAGER_API,
  type ContainerHostTarget,
  type ContainerManagerApi,
} from '@decabill/container-manager-api';
import { Inject, Injectable } from '@nestjs/common';

import {
  COMPOSE_AVAILABLE_SCRIPT,
  HOST_ADDRESSES_SCRIPT,
  LISTENING_PORTS_SCRIPT,
} from '../../constants/app-store-host.constants';
import { STATUS_WAIT_MS, STARTING_WAIT_MS, STATUS_POLL_MS } from '../../constants/app-store-operations.constants';
import { AppStoreInstallationsRepository } from '../../repositories/app-store-installations.repository';
import type { AppStoreServerInstallation } from '../../types/app-store-installation.types';
import {
  logTail,
  networksExistScript,
  oneTimeServices,
  isPortInUse,
  parseListeningPorts,
  parseProjectStatus,
  projectStatusScript,
} from '../../utils/app-store-host.utils';
import { OperationError } from '../../utils/operation-error.utils';
import { AppStoreEventsService } from '../app-store-events.service';

/** What the server says: whether an application can be deployed there, and whether its containers run. */
@Injectable()
export class AppStoreHostChecksService {
  constructor(
    private readonly installations: AppStoreInstallationsRepository,
    private readonly events: AppStoreEventsService,
    @Inject(CONTAINER_MANAGER_API) private readonly containers: ContainerManagerApi,
  ) {}

  async requireCompose(target: ContainerHostTarget): Promise<void> {
    const result = await this.containers.hosts.exec(target, COMPOSE_AVAILABLE_SCRIPT);

    if (result.code !== 0) {
      throw new OperationError('Docker Compose is not available on the server yet (the Containers add-on installs it)');
    }
  }

  /** Port conflicts with other processes, addresses and networks that must exist. */
  async checkHost(target: ContainerHostTarget, installation: AppStoreServerInstallation, log: string[]): Promise<void> {
    const published = Object.entries(installation.bindings.ports).filter(([, binding]) => binding.mode !== 'private');

    if (published.length > 0) {
      const status = parseProjectStatus(
        (await this.containers.hosts.exec(target, projectStatusScript(installation.project))).stdout ?? '',
      );
      // Ports of the installation itself are in use while it runs: only check them when it is not running.
      const listening =
        status.running > 0
          ? []
          : parseListeningPorts((await this.containers.hosts.exec(target, LISTENING_PORTS_SCRIPT)).stdout ?? '');

      for (const [name, binding] of published) {
        const first = binding.hostPort;

        if (first === null) continue;

        const address = binding.mode === 'localhost' ? '127.0.0.1' : binding.mode === 'address' ? binding.address : '';
        const used = Array.from({ length: binding.count ?? 1 }, (_, index) => first + index).find((port) =>
          isPortInUse(listening, { protocol: binding.protocol, port, address }),
        );

        if (used !== undefined) {
          const choice = address ? 'another port' : 'another port or a single address of the server';

          throw new OperationError(
            `Host port ${used} (${name}) is already in use on the server. ` +
              (installation.lastDeployedAt
                ? `Choose ${choice}`
                : `Remove the application and install it again with ${choice}`),
          );
        }
      }

      const addresses = published
        .filter(([, binding]) => binding.mode === 'address')
        .map(([, binding]) => binding.address);

      if (addresses.length > 0) {
        const own = new Set(
          ((await this.containers.hosts.exec(target, HOST_ADDRESSES_SCRIPT)).stdout ?? '')
            .split('\n')
            .map((line) => line.trim().toLowerCase())
            .filter(Boolean),
        );

        for (const address of addresses) {
          if (!own.has(address.toLowerCase())) throw new OperationError(`The server has no address ${address}`);
        }
      }
    }

    if (installation.bindings.networks.length > 0) {
      const result = await this.containers.hosts.exec(target, networksExistScript(installation.bindings.networks));

      if (result.code !== 0) {
        throw new OperationError(
          `Docker networks not found on the server: ${logTail(result.stdout, 300).replace(/\n/g, ', ')}`,
        );
      }
    }

    log.push('Host checks passed');
  }

  async waitForContainers(
    target: ContainerHostTarget,
    project: string,
    oneTime: ReadonlySet<string>,
  ): Promise<{ healthy: boolean; running: number; total: number; message: string }> {
    const startedAt = Date.now();
    let last = { total: 0, running: 0, unhealthy: 0, starting: 0 };

    while (Date.now() - startedAt < (last.starting > 0 ? STARTING_WAIT_MS : STATUS_WAIT_MS)) {
      last = parseProjectStatus(
        (await this.containers.hosts.exec(target, projectStatusScript(project))).stdout ?? '',
        oneTime,
      );

      if (last.total > 0 && last.running === last.total && last.starting === 0 && last.unhealthy === 0) {
        return { healthy: true, running: last.running, total: last.total, message: '' };
      }

      if (last.unhealthy > 0) break;

      await new Promise((resolve) => setTimeout(resolve, STATUS_POLL_MS));
    }

    return {
      healthy: false,
      running: last.running,
      total: last.total,
      message:
        last.unhealthy > 0
          ? `${last.unhealthy} of ${last.total} containers are unhealthy`
          : last.starting > 0
            ? `${last.starting} of ${last.total} containers are still starting`
            : `${last.running} of ${last.total} containers are running`,
    };
  }

  /** Container status of every settled installation of a service. */
  async refreshStatus(installation: AppStoreServerInstallation): Promise<void> {
    if (!['running', 'degraded', 'stopped'].includes(installation.status)) return;

    const target = await this.containers.hosts.getTarget(installation.subscriptionId, installation.subscriptionItemId);
    const status = parseProjectStatus(
      (await this.containers.hosts.exec(target, projectStatusScript(installation.project))).stdout ?? '',
      oneTimeServices(installation.composeYaml),
    );
    const next =
      status.total === 0 || status.running === 0
        ? 'stopped'
        : status.running === status.total && status.unhealthy === 0
          ? 'running'
          : 'degraded';

    await this.installations.updateStatus(installation.id, {
      status: next,
      statusMessage:
        next === 'running'
          ? null
          : status.unhealthy > 0
            ? `${status.unhealthy} of ${status.total} containers are unhealthy`
            : `${status.running} of ${status.total} containers are running`,
      runningCount: status.running,
      containerCount: status.total,
      lastCheckedAt: new Date(),
    });

    if (next !== installation.status && next !== 'running') {
      this.events.installation('app_installation.failed', installation, {
        operation: 'status',
        errorMessage: `${installation.name} is ${next}`,
      });
    }
  }
}
