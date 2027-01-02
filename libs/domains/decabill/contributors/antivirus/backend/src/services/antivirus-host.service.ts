import {
  NODE_EXECUTION,
  type NodeExecResult,
  type NodeExecutionApi,
  type ServiceRecord,
} from '@forepath/decabill/backend/util-contributor-host';
import { BadRequestException, Inject, Injectable } from '@nestjs/common';

import { ANTIVIRUS_PURPOSE } from '../constants/antivirus.constants';
import { type AntivirusHostExecOptions } from '../types/antivirus-host.types';
import { tryResolvePublicIp } from '../utils/antivirus-host.utils';

const DEFAULT_TIMEOUT_MS = 60_000;

function resolvePublicIp(item: { serverInfoSnapshot?: Record<string, unknown> | null }): string {
  const ip = tryResolvePublicIp(item);

  if (!ip) {
    throw new BadRequestException('Service public IP is not available');
  }

  return ip;
}

/**
 * Runs Antivirus scripts on a service's host: through its node agent when connected, otherwise over SSH (literal public
 * IP of the server info snapshot only, as the Container Manager does).
 */
@Injectable()
export class AntivirusHostService {
  constructor(@Inject(NODE_EXECUTION) private readonly nodeExecution: NodeExecutionApi) {}

  async run(item: ServiceRecord, script: string, options: AntivirusHostExecOptions = {}): Promise<NodeExecResult> {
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
  async assertReachable(item: ServiceRecord): Promise<void> {
    if (await this.nodeExecution.usesAgent(item)) return;

    resolvePublicIp(item);

    if (!item.sshPrivateKey) {
      throw new BadRequestException('SSH access is not available for this service');
    }
  }

  /** Whether commands can run on the host right now (no errors). */
  async canReach(item: ServiceRecord): Promise<boolean> {
    if (await this.nodeExecution.usesAgent(item)) return true;

    return !!item.sshPrivateKey && tryResolvePublicIp(item) !== null;
  }
}
