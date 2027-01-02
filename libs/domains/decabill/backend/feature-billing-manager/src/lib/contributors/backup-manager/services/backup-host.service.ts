import { isIP } from 'node:net';

import type { NodeExecResult } from '@forepath/decabill/backend/util-contributor-host';
import { ConflictException, Injectable } from '@nestjs/common';

import type { SubscriptionItemEntity } from '../../../entities/subscription-item.entity';
import { NodeExecutionService } from '../../../services/node-execution.service';
import { BACKUP_PURPOSE } from '../constants/backup-manager.constants';

export interface BackupHostExecOptions {
  purpose?: string;
  timeoutMs?: number;
  mode?: 'interactive' | 'durable';
  /** stdin (credentials): never logged, purged from stored agent operations. */
  input?: string;
  waitForSshMs?: number;
}

/** Runs the add-on's scripts on a service's server: through its node agent when connected, otherwise over SSH. */
@Injectable()
export class BackupHostService {
  constructor(private readonly nodeExecution: NodeExecutionService) {}

  async run(
    item: SubscriptionItemEntity,
    script: string,
    options: BackupHostExecOptions = {},
  ): Promise<NodeExecResult> {
    const base = {
      purpose: options.purpose ?? BACKUP_PURPOSE,
      timeoutMs: options.timeoutMs ?? 60_000,
      ...(options.mode ? { mode: options.mode } : {}),
      ...(options.input !== undefined ? { input: options.input, sensitive: true } : {}),
    };

    if (await this.nodeExecution.usesAgent(item)) {
      return await this.nodeExecution.exec(item, script, base);
    }

    const host = publicIpOf(item);

    if (!host || !item.sshPrivateKey) {
      throw new ConflictException({
        code: 'server_unreachable',
        message: 'The server of this service cannot be reached',
      });
    }

    return await this.nodeExecution.exec(item, script, {
      ...base,
      sshHost: host,
      waitForSshMs: options.waitForSshMs ?? 30_000,
    });
  }

  async canReach(item: SubscriptionItemEntity): Promise<boolean> {
    return (!!item.sshPrivateKey && publicIpOf(item) !== null) || (await this.nodeExecution.usesAgent(item));
  }
}

/** Literal IP of the server snapshot only: a poisoned snapshot cannot name another host. */
function publicIpOf(item: Pick<SubscriptionItemEntity, 'serverInfoSnapshot'>): string | null {
  const ip = item.serverInfoSnapshot?.['publicIp'];

  return typeof ip === 'string' && isIP(ip.trim()) !== 0 ? ip.trim() : null;
}
