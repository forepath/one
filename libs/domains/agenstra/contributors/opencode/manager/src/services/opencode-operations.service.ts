import { WAITING_LINES, type WaitingLinesApi } from '@forepath/agenstra/backend/util-contributor-host';
import { KeyedFifoQueue } from '@forepath/shared/backend/util-keyed-queue';
import { ConflictException, Inject, Injectable } from '@nestjs/common';

import { OPENCODE_KEY, OPENCODE_SYNC_QUEUE_WAIT_MS } from '../constants/opencode.constants';
import { OPENCODE_SETTINGS } from '../constants/opencode.settings';
import type { OpencodeSyncEffectiveResult } from '../types/opencode-config.types';
import { isOperationBusy, operationBusyError } from '../utils/operation-busy.utils';

/**
 * Config syncs and MCP authorization calls of one agent run one after another: both change the worker's OpenCode
 * config, and each change reloads OpenCode's instances. Overlapping, a call reaches an instance that is being
 * disposed (it then runs with the old config or hangs). In-process: one agent-manager owns an agent's worker.
 */
@Injectable()
export class OpenCodeOperationsService {
  private readonly agentOperations = new KeyedFifoQueue(operationBusyError);

  constructor(@Inject(WAITING_LINES) waitingLines: WaitingLinesApi) {
    waitingLines.register(OPENCODE_KEY, this.agentOperations);
  }

  /** Runs a sync after earlier operations. When they take too long, it stays pending on the controller. */
  async runSync(
    agentId: string,
    operation: () => Promise<OpencodeSyncEffectiveResult>,
  ): Promise<OpencodeSyncEffectiveResult> {
    try {
      return await this.agentOperations.run(agentId, OPENCODE_SYNC_QUEUE_WAIT_MS, operation);
    } catch (error) {
      if (!isOperationBusy(error)) {
        throw error;
      }

      return { ok: false, defer: true, error: error.message };
    }
  }

  /**
   * Runs an MCP authorization call after earlier config syncs / authorization calls of the agent; refuses with 409 when they take longer than `OPENCODE_AGENT_OPERATION_WAIT_MS`.
   */
  async runAgentOperation<T>(agentId: string, operation: () => Promise<T>): Promise<T> {
    const waitMs = OPENCODE_SETTINGS.values.operationWaitMs;

    try {
      return await this.agentOperations.run(agentId, waitMs, operation);
    } catch (error) {
      if (isOperationBusy(error)) {
        throw new ConflictException(error.message);
      }

      throw error;
    }
  }
}
