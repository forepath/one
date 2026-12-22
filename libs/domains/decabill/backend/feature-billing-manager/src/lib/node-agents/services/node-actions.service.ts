import {
  NODE_AGENT_DEFAULT_MAX_OUTPUT_BYTES,
  NODE_AGENT_MAX_ACTION_TIMEOUT_MS,
  type NodeAgentExecPayload,
  type NodeAgentUpdatePayload,
} from '@forepath/decabill/shared/util-node-agent-protocol';
import { getTenantIdOrDefault } from '@forepath/shared/backend';
import { Injectable, Logger } from '@nestjs/common';

import { NODE_ACTION_FINAL_STATUSES, type NodeActionEntity, type NodeActionMode } from '../entities/node-action.entity';
import { nodeActionQueueTtlHours } from '../node-agent.settings';
import { NodeActionsRepository } from '../repositories/node-actions.repository';

import { NodeAgentBusService } from './node-agent-bus.service';

export interface EnqueueNodeActionParams {
  nodeAgentId: string;
  subscriptionItemId: string;
  purpose: string;
  mode: NodeActionMode;
  timeoutMs: number;
  /** Queue expiry for durable actions (default setting); interactive actions expire after their timeout. */
  queueTtlMs?: number;
}

export interface NodeActionOutcome {
  status: NodeActionEntity['status'];
  exitCode: number | null;
  stdout: string;
  stderr: string;
  truncated: boolean;
  error?: string | null;
}

const POLL_INTERVAL_MS = 2_000;

/** Parses the encrypted output column (never throws). */
export function parseActionOutput(output: string | null | undefined): {
  stdout: string;
  stderr: string;
  truncated: boolean;
} {
  if (!output) return { stdout: '', stderr: '', truncated: false };

  try {
    const value = JSON.parse(output) as Record<string, unknown>;

    return {
      stdout: typeof value['stdout'] === 'string' ? value['stdout'] : '',
      stderr: typeof value['stderr'] === 'string' ? value['stderr'] : '',
      truncated: value['truncated'] === true,
    };
  } catch {
    return { stdout: '', stderr: '', truncated: false };
  }
}

/**
 * Queue of node operations. Rows are the source of truth (payload encrypted at rest); the bus only announces ids so the
 * API process holding the agent's socket dispatches at once, and waiters wake up on results (with polling fallback).
 */
@Injectable()
export class NodeActionsService {
  private readonly logger = new Logger(NodeActionsService.name);

  constructor(
    private readonly actions: NodeActionsRepository,
    private readonly bus: NodeAgentBusService,
  ) {}

  /** Scripts above this size are refused here (the agent would drop them and the action would only time out). */
  static readonly MAX_SCRIPT_BYTES = 8 * 1024 * 1024;

  async enqueueExec(
    params: EnqueueNodeActionParams & {
      script: string;
      scriptMode: NodeAgentExecPayload['mode'];
      maxOutputBytes?: number;
    },
  ) {
    if (Buffer.byteLength(params.script, 'utf8') > NodeActionsService.MAX_SCRIPT_BYTES) {
      throw new Error('Script is too large for a node action (8 MiB)');
    }

    const payload: NodeAgentExecPayload = {
      mode: params.scriptMode,
      script: params.script,
      maxOutputBytes: params.maxOutputBytes ?? NODE_AGENT_DEFAULT_MAX_OUTPUT_BYTES,
    };

    return await this.enqueue(params, 'exec', payload);
  }

  async enqueueUpdate(params: EnqueueNodeActionParams & NodeAgentUpdatePayload) {
    return await this.enqueue(params, 'agent.update', { version: params.version, sha256: params.sha256 });
  }

  /**
   * Removes the stored payload of an action (sensitive commands): it is not sent again after a reconnect. Never throws.
   */
  async purgePayload(actionId: string): Promise<void> {
    try {
      await this.actions.clearPayload(actionId);
    } catch (error: unknown) {
      this.logger.warn(`Payload of node action ${actionId} not purged: ${(error as Error).message}`);
    }
  }

  /**
   * Waits for an action to finish (bus notification or polling). Interactive actions still queued when the wait ends
   * are canceled; anything else is left to the maintenance job (timeout).
   */
  async waitForOutcome(actionId: string, waitMs: number): Promise<NodeActionOutcome> {
    const tenantId = getTenantIdOrDefault();
    const deadline = Date.now() + waitMs;
    let wake: (() => void) | null = null;
    const unsubscribe = this.bus.onResult((event) => {
      if (event.actionId === actionId && event.tenantId === tenantId) wake?.();
    });

    try {
      for (;;) {
        const action = await this.actions.findById(actionId);

        if (!action) throw new Error('Node action not found');

        if (NODE_ACTION_FINAL_STATUSES.includes(action.status)) {
          return {
            status: action.status,
            exitCode: action.exitCode ?? null,
            ...parseActionOutput(action.output),
            error: action.error,
          };
        }

        const remaining = deadline - Date.now();

        if (remaining <= 0) {
          if (action.mode === 'interactive') {
            await this.actions.transition(action.id, ['queued'], {
              status: 'canceled',
              finishedAt: new Date(),
              error: 'Not picked up in time',
              payload: null,
            });
          }

          return {
            status: action.status,
            exitCode: null,
            stdout: '',
            stderr: '',
            truncated: false,
            error: 'Timed out waiting for the node agent',
          };
        }

        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, Math.min(POLL_INTERVAL_MS, remaining));

          wake = () => {
            clearTimeout(timer);
            resolve();
          };
        });
        wake = null;
      }
    } finally {
      unsubscribe();
    }
  }

  private async enqueue(params: EnqueueNodeActionParams, kind: string, payload: object): Promise<NodeActionEntity> {
    const timeoutMs = Math.min(NODE_AGENT_MAX_ACTION_TIMEOUT_MS, Math.max(1_000, Math.round(params.timeoutMs)));
    const queueTtlMs =
      params.mode === 'interactive' ? timeoutMs : (params.queueTtlMs ?? nodeActionQueueTtlHours() * 3_600_000);
    const action = await this.actions.create({
      nodeAgentId: params.nodeAgentId,
      subscriptionItemId: params.subscriptionItemId,
      kind,
      mode: params.mode,
      purpose: params.purpose.slice(0, 64),
      payload: JSON.stringify(payload),
      timeoutMs,
      expiresAt: new Date(Date.now() + queueTtlMs),
    });

    this.bus.publishDispatch({
      tenantId: getTenantIdOrDefault(),
      nodeAgentId: params.nodeAgentId,
      actionId: action.id,
    });
    this.logger.debug(`Queued node action ${action.id} (${params.purpose}) for agent ${params.nodeAgentId}`);

    return action;
  }
}
