import type { NodeExecOptions, SshExecResult } from '@forepath/decabill/backend/util-contributor-host';
import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';

import { NodeExecutionService, type NodeAgentExecutionTransport } from '../../services/node-execution.service';
import { nodeAgentOfflineAfterSeconds } from '../node-agent.settings';
import { NodeAgentsRepository } from '../repositories/node-agents.repository';

import { NodeActionsService } from './node-actions.service';

/** Extra wait beyond the command timeout (dispatch, output transfer). */
const WAIT_GRACE_MS = 15_000;
const DEFAULT_TIMEOUT_MS = 5 * 60_000;

/** Registers the node agent as transport of NodeExecutionService (commands become node actions). */
@Injectable()
export class NodeAgentTransportService implements NodeAgentExecutionTransport, OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(NodeAgentTransportService.name);

  constructor(
    private readonly execution: NodeExecutionService,
    private readonly agents: NodeAgentsRepository,
    private readonly actions: NodeActionsService,
  ) {}

  onModuleInit(): void {
    this.execution.setAgentTransport(this);
  }

  onModuleDestroy(): void {
    this.execution.setAgentTransport(null);
  }

  async isOnline(subscriptionItemId: string): Promise<boolean> {
    const agent = await this.agents.findForItem(subscriptionItemId);

    return (
      !!agent &&
      agent.status === 'enrolled' &&
      agent.connected &&
      !!agent.lastSeenAt &&
      Date.now() - agent.lastSeenAt.getTime() <= nodeAgentOfflineAfterSeconds() * 1000
    );
  }

  async exec(
    subscriptionItemId: string,
    command: string,
    options: NodeExecOptions,
  ): Promise<SshExecResult & { truncated?: boolean }> {
    const agent = await this.agents.findForItem(subscriptionItemId);

    if (!agent || agent.status !== 'enrolled') {
      throw new Error(`No enrolled node agent for service ${subscriptionItemId}`);
    }

    const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    const action = await this.actions.enqueueExec({
      nodeAgentId: agent.id,
      subscriptionItemId,
      purpose: options.purpose,
      // Secrets are never redelivered after a reconnect (durable actions are).
      mode: options.sensitive ? 'interactive' : (options.mode ?? 'interactive'),
      timeoutMs,
      script: command,
      scriptMode: options.script ? 'file' : 'command',
    });
    let outcome: Awaited<ReturnType<NodeActionsService['waitForOutcome']>>;

    try {
      outcome = await this.actions.waitForOutcome(action.id, timeoutMs + WAIT_GRACE_MS);
    } finally {
      // Final states clear the payload already; this also covers actions still running when the wait ended.
      if (options.sensitive) await this.actions.purgePayload(action.id);
    }

    if (outcome.status !== 'succeeded' && outcome.status !== 'failed') {
      throw new Error(`Node agent action ${outcome.status}: ${outcome.error ?? 'no result'}`);
    }

    // No exit code (timeout, spawn error): fail like the SSH executor does instead of returning a result.
    if (outcome.exitCode === null) {
      throw new Error(`Node agent command failed: ${outcome.error ?? 'no exit code'}`);
    }

    if (outcome.truncated) {
      this.logger.warn(`Output of node action ${action.id} (${options.purpose}) was truncated`);
    }

    return { stdout: outcome.stdout, stderr: outcome.stderr, code: outcome.exitCode, truncated: outcome.truncated };
  }
}
