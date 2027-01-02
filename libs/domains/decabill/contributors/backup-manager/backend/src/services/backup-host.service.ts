import {
  type NodeExecResult,
  NODE_EXECUTION,
  type NodeExecutionApi,
  type ServiceRecord,
} from '@forepath/decabill/backend/util-contributor-host';
import { ConflictException, Inject, Injectable } from '@nestjs/common';

import { BACKUP_PURPOSE } from '../constants/backup-host.constants';
import type { BackupHostExecOptions } from '../types/backup-access.types';
import { publicIpOf } from '../utils/backup-access.utils';

/** Runs the add-on's scripts on a service's server: through its node agent when connected, otherwise over SSH. */
@Injectable()
export class BackupHostService {
  constructor(@Inject(NODE_EXECUTION) private readonly nodeExecution: NodeExecutionApi) {}

  async run(item: ServiceRecord, script: string, options: BackupHostExecOptions = {}): Promise<NodeExecResult> {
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

  async canReach(item: ServiceRecord): Promise<boolean> {
    return (!!item.sshPrivateKey && publicIpOf(item) !== null) || (await this.nodeExecution.usesAgent(item));
  }
}
