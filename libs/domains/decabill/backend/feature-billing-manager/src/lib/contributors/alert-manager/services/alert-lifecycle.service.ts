import { Injectable, Logger } from '@nestjs/common';

import type { AddonCustomerTask, AddonCustomerTasksContext } from '../../../customer-tasks/customer-tasks.types';
import type { AlertSeverity } from '../../../metrics/alert-rules.types';
import type { MetricChart, MetricQuery } from '../../../metrics/service-metrics.types';
import { NodeAgentMetricSamplesRepository } from '../../../node-agents/repositories/node-agent-misc.repositories';
import { NodeAgentsRepository } from '../../../node-agents/repositories/node-agents.repository';
import { nodeAgentChartsFromSamples } from '../../../node-agents/utils/node-agent-metrics.utils';
import { NodeExecutionService } from '../../../services/node-execution.service';
import {
  ALERT_CUSTOMER_TASK_TYPE,
  ALERT_HOST_SAMPLE_INTERVAL_MS,
  ALERT_PURPOSE,
  ALERT_READ_SCOPE,
} from '../constants/alert-manager.constants';
import { alertConcurrency, alertHistoryDays } from '../constants/alert-manager.settings';
import { AlertChannelsRepository } from '../repositories/alert-channels.repository';
import { AlertDeliveriesRepository, AlertIncidentsRepository } from '../repositories/alert-incidents.repository';
import { AlertRulesRepository } from '../repositories/alert-rules.repository';
import { AlertServicesRepository } from '../repositories/alert-services.repository';
import { ALERT_HOST_METRICS_SCRIPT, parseHostMetrics, withAverageCpu } from '../utils/alert-host-script.utils';

import { AlertAccessService } from './alert-access.service';
import { AlertDeliveryService } from './alert-delivery.service';
import { forEachParallel } from './alert-evaluator.service';
import { AlertLimitsService } from './alert-limits.service';
import { AlertRulesService } from './alert-rules.service';

const SEVERITY_ORDER: readonly AlertSeverity[] = ['danger', 'warning', 'info'];
const DAY_MS = 86_400_000;
const SAMPLE_RETENTION_DAYS = 30;
const SCRIPT_TIMEOUT_MS = 30_000;
/** An older reading says too little about now. */
const CPU_AVERAGE_MAX_MS = 20 * 60_000;
/** Unreachable servers are asked again after this time only. */
const RETRY_AFTER_MS = 15 * 60_000;

/** Start and end of the add-on on a service, server metrics where no node agent reports them, and clean-up. */
@Injectable()
export class AlertLifecycleService {
  private readonly logger = new Logger(AlertLifecycleService.name);
  private readonly unreachableUntil = new Map<string, number>();

  constructor(
    private readonly services: AlertServicesRepository,
    private readonly ruleRows: AlertRulesRepository,
    private readonly incidents: AlertIncidentsRepository,
    private readonly messages: AlertDeliveriesRepository,
    private readonly agents: NodeAgentsRepository,
    private readonly agentSamples: NodeAgentMetricSamplesRepository,
    private readonly access: AlertAccessService,
    private readonly channels: AlertChannelsRepository,
    private readonly rules: AlertRulesService,
    private readonly delivery: AlertDeliveryService,
    private readonly node: NodeExecutionService,
    private readonly limits: AlertLimitsService,
  ) {}

  /** The predefined rules appear with the first check; the default channel has to exist before. */
  async provision(ctx: { subscriptionId: string; subscriptionItemId?: string }): Promise<void> {
    const context = ctx.subscriptionItemId ? await this.access.find(ctx.subscriptionId, ctx.subscriptionItemId) : null;

    if (context) await this.channels.ensureLogin(context.ownerUserId);
  }

  /** Running alerts end; rules, presets and the history stay for a later activation. */
  async teardown(ctx: { subscriptionItemId?: string }): Promise<void> {
    if (!ctx.subscriptionItemId) return;

    for (const rule of await this.ruleRows.findByItem(ctx.subscriptionItemId)) {
      if (rule.state !== 'ok') await this.rules.reset(rule, 'service_ended');
    }
  }

  async summary(itemId: string): Promise<Record<string, unknown>> {
    return { firing: (await this.incidents.findFiringByItem(itemId)).length };
  }

  /**
   * Running alerts as tasks on the customer's dashboard, most severe first. Without muted ones (the customer knows) and
   * without those that follow a notice of an add-on: that add-on's own condition is a task already.
   */
  async customerTasks({ userId, services, limit, now }: AddonCustomerTasksContext): Promise<AddonCustomerTask[]> {
    const itemIds = services.map((service) => service.itemId);
    const incidents = await this.incidents.findFiringOfUser(userId, itemIds);

    if (incidents.length === 0) return [];

    const rules = new Map((await this.ruleRows.findByItems(itemIds)).map((rule) => [rule.id, rule]));

    return incidents
      .filter((incident) => {
        const rule = incident.ruleId ? rules.get(incident.ruleId) : undefined;

        return rule?.condition.type === 'metric' && !(rule.mutedUntil && rule.mutedUntil > now);
      })
      .sort((a, b) => SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity))
      .slice(0, limit)
      .map((incident) => ({
        type: ALERT_CUSTOMER_TASK_TYPE,
        itemId: incident.id,
        serviceItemId: incident.subscriptionItemId,
        severity: incident.severity,
        scope: ALERT_READ_SCOPE,
        occurredAt: incident.startedAt.toISOString(),
        params: {
          ruleName: incident.ruleName,
          ruleNameDe: incident.ruleNameDe ?? null,
          value: incident.value ?? null,
          unit: incident.unit ?? null,
        },
      }));
  }

  /** Same charts as the node agent's, from the values the add-on collected; none when it never had to. */
  async metrics(itemId: string, query: MetricQuery): Promise<MetricChart[]> {
    const samples = await this.services.findSamples(itemId, query.from, query.to);

    return samples.length > 0 ? nodeAgentChartsFromSamples(samples) : [];
  }

  async collectTenant(now: Date): Promise<void> {
    const items = await this.services.findRunning();
    const agents = new Map(
      (await this.agents.findForItems(items.map((item) => item.id))).map((agent) => [agent.subscriptionItemId, agent]),
    );

    await forEachParallel(items, alertConcurrency(), async (item) => {
      if ((this.unreachableUntil.get(item.id) ?? 0) > now.getTime()) return;

      try {
        if (agents.get(item.id)?.status === 'enrolled' && (await this.agentReports(item.id, now))) return;

        if (!(await this.node.canExecute(item))) return;

        const result = await this.node.exec(item, ALERT_HOST_METRICS_SCRIPT, {
          purpose: ALERT_PURPOSE,
          script: true,
          timeoutMs: SCRIPT_TIMEOUT_MS,
        });
        const metrics = parseHostMetrics(result.stdout, now);

        if (!metrics) throw new Error('No usable values');

        const recent = await this.services.findSamples(item.id, new Date(now.getTime() - CPU_AVERAGE_MAX_MS), now);

        await this.services.addSample(item.id, now, withAverageCpu(metrics, recent.at(-1)?.metrics));
        this.unreachableUntil.delete(item.id);
      } catch (error) {
        this.unreachableUntil.set(item.id, now.getTime() + RETRY_AFTER_MS);
        this.logger.warn(`Server metrics of ${item.id} not collected: ${(error as Error).message}`);
      }
    });
  }

  async maintain(now: Date): Promise<void> {
    await this.delivery.requeueStale(now);
    await this.limits.cleanUp(now);

    const before = new Date(now.getTime() - alertHistoryDays() * DAY_MS);

    await this.incidents.deleteResolvedBefore(before);
    await this.messages.deleteFinishedBefore(before);
    await this.services.deleteSamplesBefore(new Date(now.getTime() - SAMPLE_RETENTION_DAYS * DAY_MS));
  }

  /** An agent that stopped reporting is replaced by the add-on until it is back. */
  private async agentReports(itemId: string, now: Date): Promise<boolean> {
    const from = new Date(now.getTime() - 2 * ALERT_HOST_SAMPLE_INTERVAL_MS);

    return (await this.agentSamples.findInRange(itemId, from, now)).length > 0;
  }
}
