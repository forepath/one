import { isIP } from 'node:net';

import { BadRequestException, Injectable } from '@nestjs/common';

import type { SubscriptionItemEntity } from '../../../entities/subscription-item.entity';
import { NodeExecutionService, type NodeExecResult } from '../../../services/node-execution.service';
import { ANTIVIRUS_PURPOSE } from '../constants/antivirus.constants';

const DEFAULT_TIMEOUT_MS = 60_000;

export interface AntivirusHostExecOptions {
  purpose?: string;
  timeoutMs?: number;
  mode?: 'interactive' | 'durable';
  /** SSH fallback only: wait this long for sshd (fresh servers, reboots). */
  waitForSshMs?: number;
}

/**
 * Runs Antivirus scripts on a service's host: through its node agent when connected, otherwise over SSH (literal public
 * IP of the server info snapshot only, as the Container Manager does).
 */
@Injectable()
export class AntivirusHostService {
  constructor(private readonly nodeExecution: NodeExecutionService) {}

  async run(
    item: SubscriptionItemEntity,
    script: string,
    options: AntivirusHostExecOptions = {},
  ): Promise<NodeExecResult> {
    const base = {
      purpose: options.purpose ?? ANTIVIRUS_PURPOSE,
      timeoutMs: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
      ...(options.mode ? { mode: options.mode } : {}),
    };

    if (await this.nodeExecution.usesAgent(item)) {
      return await this.nodeExecution.exec(item, script, base);
    }

    const host = resolvePublicIp(item);

    if (!item.sshPrivateKey) {
      throw new BadRequestException('SSH access is not available for this service');
    }

    return await this.nodeExecution.exec(item, script, {
      ...base,
      sshHost: host,
      waitForSshMs: options.waitForSshMs ?? DEFAULT_TIMEOUT_MS,
    });
  }

  /** Throws the client errors of an unreachable host (no agent; no SSH key or public IP). */
  async assertReachable(item: SubscriptionItemEntity): Promise<void> {
    if (await this.nodeExecution.usesAgent(item)) return;

    resolvePublicIp(item);

    if (!item.sshPrivateKey) {
      throw new BadRequestException('SSH access is not available for this service');
    }
  }

  /** Whether commands can run on the host right now (no errors). */
  async canReach(item: SubscriptionItemEntity): Promise<boolean> {
    if (await this.nodeExecution.usesAgent(item)) return true;

    return !!item.sshPrivateKey && tryResolvePublicIp(item) !== null;
  }
}

export function tryResolvePublicIp(item: { serverInfoSnapshot?: Record<string, unknown> | null }): string | null {
  const snapshot = item.serverInfoSnapshot;
  const ip = snapshot && typeof snapshot['publicIp'] === 'string' ? snapshot['publicIp'].trim() : '';

  // Only literal IPv4/IPv6 hosts: blocks hostnames / shell metacharacters if a snapshot is poisoned.
  return ip && isIP(ip) !== 0 ? ip : null;
}

function resolvePublicIp(item: { serverInfoSnapshot?: Record<string, unknown> | null }): string {
  const ip = tryResolvePublicIp(item);

  if (!ip) {
    throw new BadRequestException('Service public IP is not available');
  }

  return ip;
}
