import { isIP } from 'node:net';

import {
  NODE_EXECUTION,
  type NodeExecResult,
  type NodeExecutionApi,
  type ServiceRecord,
} from '@forepath/decabill/backend/util-contributor-host';
import { BadRequestException, Inject, Injectable, Logger } from '@nestjs/common';

import { ServerReachability } from '../../utils/server-reachability.utils';

const DEFAULT_SSH_TIMEOUT_MS = 60_000;

/** Runs commands on the server of a service, through the node agent or SSH. */
@Injectable()
export class ContainerHostService {
  private readonly logger = new Logger(ContainerHostService.name);
  private readonly reachability = new ServerReachability();

  constructor(@Inject(NODE_EXECUTION) private readonly nodeExecution: NodeExecutionApi) {}

  /**
   * Runs a command on the service's host: through its node agent when connected, otherwise over SSH (waits for sshd
   * first, literal public IP only, as before). `input` becomes the command's stdin (data stays off the command line);
   * `sensitive`: input or output carry secrets, nothing of it is kept in the agent's history.
   */
  async runOnHost(
    item: ServiceRecord,
    command: string,
    timeoutMs = DEFAULT_SSH_TIMEOUT_MS,
    waitForSshMs = DEFAULT_SSH_TIMEOUT_MS,
    input?: string,
    options: { sensitive?: boolean } = {},
  ): Promise<NodeExecResult> {
    const stdin = { ...(input !== undefined ? { input } : {}), ...options };

    if (await this.nodeExecution.usesAgent(item)) {
      return await this.nodeExecution.exec(item, command, { purpose: 'container-manager', timeoutMs, ...stdin });
    }

    const host = this.resolvePublicIp(item);

    this.requirePrivateKey(item);

    return await this.reachability.ask(
      item.id,
      async () =>
        await this.nodeExecution.exec(item, command, {
          purpose: 'container-manager',
          timeoutMs,
          sshHost: host,
          waitForSshMs,
          ...stdin,
        }),
    );
  }

  /** Something else shows that the server runs again. */
  serverIsBack(itemId: string): void {
    this.reachability.isBack(itemId);
  }

  /** Throws the client errors of an unreachable host (no agent; no SSH key or public IP). */
  async assertReachable(item: ServiceRecord): Promise<void> {
    if (await this.nodeExecution.usesAgent(item)) return;

    this.resolvePublicIp(item);
    this.requirePrivateKey(item);
  }

  async execDockerJson(item: ServiceRecord, command: string): Promise<string> {
    const result = await this.runOnHost(item, command);

    if (result.code !== 0) {
      this.logger.warn(`Docker command failed on item ${item.id} (${result.transport}): exit ${result.code}`);
      throw new Error('Docker command failed');
    }

    return result.stdout ?? '';
  }

  private requirePrivateKey(item: ServiceRecord): string {
    if (!item.sshPrivateKey) {
      throw new BadRequestException('SSH access is not available for this service');
    }

    return item.sshPrivateKey;
  }

  private resolvePublicIp(item: { serverInfoSnapshot?: Record<string, unknown> | null }): string {
    const snapshot = item.serverInfoSnapshot;
    const ip = snapshot && typeof snapshot['publicIp'] === 'string' ? snapshot['publicIp'].trim() : '';

    // Only allow literal IPv4/IPv6 hosts — blocks hostnames / shell metacharacters if a snapshot is poisoned.
    if (!ip || isIP(ip) === 0) {
      throw new BadRequestException('Service public IP is not available');
    }

    return ip;
  }
}
