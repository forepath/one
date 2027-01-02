import { isIP } from 'node:net';

import {
  type AddonLifecycleContext,
  NODE_EXECUTION,
  type NodeExecutionApi,
  SERVICES,
  type ServicesApi,
} from '@forepath/decabill/backend/util-contributor-host';
import { Inject, Injectable, Logger } from '@nestjs/common';

import { DOCKER_ENSURE_SCRIPT } from '../../constants/docker-setup.constants';
import { isDockerReadyOutput } from '../../utils/docker/docker-setup.utils';

/** Cloud-init of a fresh server plus a Docker install can take a while. */
const REACHABLE_TIMEOUT_MS = 10 * 60_000;
const INSTALL_TIMEOUT_MS = 20 * 60_000;

/**
 * Add-on activation of the Container Manager: probes the host for Docker (and the compose plugin) and installs it when
 * missing, like the integrated stacks do in cloud-init. A failure fails the add-on activation (`addon.provision_failed`),
 * so it is retried with the next activation run.
 */
@Injectable()
export class ContainerDockerService {
  private readonly logger = new Logger(ContainerDockerService.name);
  /** Items with an install in progress (one per server and process). */
  private readonly running = new Set<string>();

  constructor(
    @Inject(SERVICES) private readonly services: ServicesApi,
    @Inject(NODE_EXECUTION) private readonly nodeExecution: NodeExecutionApi,
  ) {}

  isInstalling(itemId: string): boolean {
    return this.running.has(itemId);
  }

  /**
   * Starts the probe / install in the background (activation must not hold up provisioning). Failures are logged and
   * reported through `onFailure`; a second call for the same item while one runs is ignored.
   */
  startEnsureDocker(
    ctx: Pick<AddonLifecycleContext, 'subscriptionId' | 'subscriptionItemId'>,
    onFailure?: (error: unknown) => Promise<void> | void,
  ): boolean {
    const itemId = ctx.subscriptionItemId;

    if (!itemId || this.running.has(itemId)) {
      return false;
    }

    this.running.add(itemId);
    void this.ensureDocker(ctx)
      .catch(async (error: unknown) => {
        this.logger.warn(
          `Docker setup failed for item ${itemId}: ${error instanceof Error ? error.message : String(error)}`,
        );
        await onFailure?.(error);
      })
      .finally(() => this.running.delete(itemId));

    return true;
  }

  async ensureDocker(ctx: Pick<AddonLifecycleContext, 'subscriptionId' | 'subscriptionItemId'>): Promise<void> {
    if (!ctx.subscriptionItemId) {
      this.logger.warn(`Container Manager activation without a service item (subscription ${ctx.subscriptionId})`);

      return;
    }

    const item = await this.services.findByIdAndSubscriptionId(ctx.subscriptionItemId, ctx.subscriptionId);

    if (!item) {
      throw new Error('Docker check needs the service, which is not available yet');
    }

    const options = { purpose: 'docker-setup', mode: 'durable' as const, timeoutMs: INSTALL_TIMEOUT_MS };
    let result;

    if (await this.nodeExecution.usesAgent(item)) {
      result = await this.nodeExecution.exec(item, DOCKER_ENSURE_SCRIPT, options);
    } else {
      const snapshot = item.serverInfoSnapshot;
      const host = snapshot && typeof snapshot['publicIp'] === 'string' ? snapshot['publicIp'].trim() : '';

      if (!item.sshPrivateKey || !host || isIP(host) === 0) {
        throw new Error('Docker check needs the service public IP and SSH access, which are not available yet');
      }

      result = await this.nodeExecution.exec(item, DOCKER_ENSURE_SCRIPT, {
        ...options,
        sshHost: host,
        waitForSshMs: REACHABLE_TIMEOUT_MS,
      });
    }

    if (result.code !== 0 || !isDockerReadyOutput(result.stdout)) {
      throw new Error(`Docker could not be installed on the host (exit ${result.code})`);
    }

    this.logger.log(`Docker is ready on item ${item.id}`);
  }
}
