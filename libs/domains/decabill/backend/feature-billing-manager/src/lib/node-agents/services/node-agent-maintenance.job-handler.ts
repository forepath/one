import { runWithTenantId } from '@forepath/shared/backend';
import { Injectable, Logger } from '@nestjs/common';

import { nodeAgentMetricsRetentionDays, nodeAgentOfflineAfterSeconds } from '../node-agent.settings';
import { NodeActionsRepository } from '../repositories/node-actions.repository';
import { NodeAgentMetricSamplesRepository } from '../repositories/node-agent-misc.repositories';
import { NodeAgentsRepository } from '../repositories/node-agents.repository';

import { NodeAgentBusService } from './node-agent-bus.service';
import { NodeAgentEnrollmentService } from './node-agent-enrollment.service';

/** Results of interactive actions are only needed by their (waiting) caller. */
const INTERACTIVE_RETENTION_MS = 60 * 60_000;
/** Durable action history kept per node. */
const HISTORY_RETENTION_MS = 90 * 86_400_000;
/** Extra time before a dispatched action counts as timed out (transfer, clock skew). */
const OVERDUE_GRACE_MS = 60_000;

/**
 * Coordinator job (all tenants): expires unused enrollment tokens and stale actions, reports agents that went offline,
 * and purges action history and host metric samples past their retention.
 */
@Injectable()
export class NodeAgentMaintenanceJobHandler {
  private readonly logger = new Logger(NodeAgentMaintenanceJobHandler.name);

  constructor(
    private readonly agents: NodeAgentsRepository,
    private readonly actions: NodeActionsRepository,
    private readonly samples: NodeAgentMetricSamplesRepository,
    private readonly bus: NodeAgentBusService,
    private readonly enrollment: NodeAgentEnrollmentService,
  ) {}

  async run(now = new Date()): Promise<void> {
    await this.agents.expireEnrollments(now);

    for (const action of await this.actions.findExpiredQueued(now)) {
      await this.finish(
        action.id,
        action.tenantId,
        ['queued'],
        'expired',
        'The node agent did not pick up the action in time',
        action,
      );
    }

    for (const action of await this.actions.findOverdue(now, OVERDUE_GRACE_MS)) {
      await this.finish(
        action.id,
        action.tenantId,
        ['dispatched', 'running'],
        'timed_out',
        'No result within the action timeout',
        action,
      );
    }

    const offlineCutoff = new Date(now.getTime() - nodeAgentOfflineAfterSeconds() * 1000);

    for (const agent of await this.agents.findNewlyOffline(offlineCutoff)) {
      await runWithTenantId(agent.tenantId, async () => {
        await this.agents.update(agent.id, { connected: false, offlineSince: now });
        await this.enrollment.notify('node_agent.offline', agent.id, agent.subscriptionItemId, {
          lastSeenAt: agent.lastSeenAt?.toISOString() ?? null,
        });
      }).catch((error: unknown) =>
        this.logger.warn(`Offline report for agent ${agent.id} failed: ${(error as Error).message}`),
      );
    }

    const purged = await this.actions.purge(
      new Date(now.getTime() - INTERACTIVE_RETENTION_MS),
      new Date(now.getTime() - HISTORY_RETENTION_MS),
    );
    const deletedSamples = await this.samples.deleteOlderThan(
      new Date(now.getTime() - nodeAgentMetricsRetentionDays() * 86_400_000),
    );

    if (purged > 0 || deletedSamples > 0) {
      this.logger.log(`Purged ${purged} node action(s) and ${deletedSamples} host metric sample(s)`);
    }
  }

  private async finish(
    actionId: string,
    tenantId: string,
    from: Array<'queued' | 'dispatched' | 'running'>,
    status: 'expired' | 'timed_out',
    error: string,
    action: { nodeAgentId: string; subscriptionItemId: string; purpose: string; mode: string },
  ): Promise<void> {
    const updated = await this.actions.finalizeUnscoped(actionId, from, {
      status,
      finishedAt: new Date(),
      error,
      payload: null,
    });

    if (!updated) return;

    this.bus.publishResult({ tenantId, actionId });

    if (action.mode === 'durable') {
      await runWithTenantId(tenantId, () =>
        this.enrollment.notify('node_action.failed', action.nodeAgentId, action.subscriptionItemId, {
          actionId,
          purpose: action.purpose,
          exitCode: null,
          error,
        }),
      );
    }
  }
}
