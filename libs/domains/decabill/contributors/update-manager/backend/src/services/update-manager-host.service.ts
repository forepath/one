import {
  NODE_EXECUTION,
  type NodeExecResult,
  type NodeExecutionApi,
  type ServiceRecord,
} from '@forepath/decabill/backend/util-contributor-host';
import { BadRequestException, Inject, Injectable } from '@nestjs/common';

import { UPDATE_MANAGER_PURPOSE } from '../constants/update-manager.constants';
import type { UpdateManagerHostExecOptions } from '../types/update-manager-host.types';
import { tryResolvePublicIp } from '../utils/update-manager-host.utils';

const DEFAULT_SSH_WAIT_MS = 60_000;

/** Runs scripts on the server of a service: through its node agent when connected, otherwise over SSH. */
@Injectable()
export class UpdateManagerHostService {
  constructor(@Inject(NODE_EXECUTION) private readonly nodeExecution: NodeExecutionApi) {}

  async run(item: ServiceRecord, command: string, options: UpdateManagerHostExecOptions): Promise<NodeExecResult> {
    const { timeoutMs, purpose = UPDATE_MANAGER_PURPOSE, waitForSshMs = DEFAULT_SSH_WAIT_MS } = options;

    if (await this.nodeExecution.usesAgent(item)) {
      return await this.nodeExecution.exec(item, command, { purpose, timeoutMs });
    }

    const host = tryResolvePublicIp(item);

    if (!host || !item.sshPrivateKey) {
      throw new BadRequestException('SSH access is not available for this service');
    }

    return await this.nodeExecution.exec(item, command, { purpose, timeoutMs, sshHost: host, waitForSshMs });
  }

  /** Throws the client errors of a server without agent, public IP or SSH key. */
  async assertReachable(item: ServiceRecord): Promise<void> {
    if (await this.nodeExecution.usesAgent(item)) return;

    if (!tryResolvePublicIp(item)) {
      throw new BadRequestException('Service public IP is not available');
    }

    if (!item.sshPrivateKey) {
      throw new BadRequestException('SSH access is not available for this service');
    }
  }

  /** Whether the server has a way to run commands at all. */
  async isReachable(item: ServiceRecord): Promise<boolean> {
    if (await this.nodeExecution.usesAgent(item)) return true;

    return !!item.sshPrivateKey && tryResolvePublicIp(item) !== null;
  }

  /** Whether commands can run right now. */
  async canExecute(item: ServiceRecord): Promise<boolean> {
    return await this.nodeExecution.canExecute(item);
  }
}
