import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { SubscriptionAddonEntity } from '../entities/subscription-addon.entity';
import { ProvisioningStatus } from '../entities/subscription-item.entity';
import { SubscriptionItemsRepository } from '../repositories/subscription-items.repository';
import { NodeExecutionService } from '../services/node-execution.service';
import { interpolateAddonScriptTemplate, parseAddonConfigFields } from '../utils/addon-config.utils';
import { LIVE_ACCESSIBLE_SUBSCRIPTION_STATUSES } from '../utils/subscription-live-access.utils';

import { AddonMetricSamplesRepository } from './addon-metric-samples.repository';
import type { MetricChart } from './service-metrics.types';
import { sanitizeMetricCharts } from './service-metrics.utils';

const DEFAULT_RETENTION_DAYS = 30;
const SCRIPT_TIMEOUT_MS = 30_000;
const MAX_OUTPUT_CHARS = 65_536;

/**
 * Parses the stdout of a metrics script: `{"charts":[{"key","title","unit","series":[{"key","label","value"}]}]}`
 * (one value per series and run). Invalid output yields no charts. Exported for tests.
 */
export function parseMetricsScriptOutput(stdout: string, collectedAt: Date): MetricChart[] {
  const text = stdout.trim().slice(0, MAX_OUTPUT_CHARS);
  const start = text.indexOf('{');
  let parsed: unknown;

  try {
    parsed = JSON.parse(start >= 0 ? text.slice(start) : text);
  } catch {
    return [];
  }

  const rawCharts = (parsed as { charts?: unknown })?.charts;

  if (!Array.isArray(rawCharts)) return [];

  const ts = collectedAt.getTime();

  return sanitizeMetricCharts(
    rawCharts.map((chart) => {
      const c = (chart ?? {}) as Record<string, unknown>;

      return {
        ...c,
        series: (Array.isArray(c['series']) ? c['series'] : []).map((s) => {
          const series = (s ?? {}) as Record<string, unknown>;

          return { ...series, points: [[ts, series['value']]] };
        }),
      };
    }),
  );
}

/**
 * Runs the metrics scripts of active script add-ons through the node agent, otherwise over SSH, and stores the samples.
 * Deletes samples older than the retention (`BILLING_ADDON_METRICS_RETENTION_DAYS`, default 30).
 */
@Injectable()
export class AddonMetricsCollectorService {
  private readonly logger = new Logger(AddonMetricsCollectorService.name);

  constructor(
    @InjectRepository(SubscriptionAddonEntity)
    private readonly subscriptionAddons: Repository<SubscriptionAddonEntity>,
    private readonly subscriptionItemsRepository: SubscriptionItemsRepository,
    private readonly samplesRepository: AddonMetricSamplesRepository,
    private readonly nodeExecution: NodeExecutionService,
  ) {}

  async deleteExpired(): Promise<void> {
    const deleted = await this.samplesRepository.deleteOlderThan(
      new Date(Date.now() - this.retentionDays() * 86_400_000),
    );

    if (deleted > 0) this.logger.log(`Deleted ${deleted} add-on metric samples past retention`);
  }

  /** Add-ons of a tenant with a metrics script on a running service. */
  async findCollectableIds(tenantId: string): Promise<string[]> {
    const rows = await this.subscriptionAddons
      .createQueryBuilder('sa')
      .innerJoinAndSelect('sa.addon', 'addon')
      .innerJoinAndSelect('sa.subscription', 'sub')
      .innerJoin('users', 'user', 'user.id = sub.user_id')
      .where('user.tenant_id = :tenantId', { tenantId })
      .andWhere('sa.status = :status', { status: 'active' })
      .andWhere("addon.implementation_type = 'script'")
      .andWhere("coalesce(addon.metrics_script_template, '') <> ''")
      .andWhere('sub.status IN (:...statuses)', { statuses: [...LIVE_ACCESSIBLE_SUBSCRIPTION_STATUSES] })
      .orderBy('sa.created_at', 'ASC')
      .getMany();

    return rows.map(({ id }) => id);
  }

  /** Runs the metrics script of one add-on on its servers and stores the result. */
  async collect(subscriptionAddonId: string): Promise<void> {
    const row = await this.subscriptionAddons.findOne({
      where: { id: subscriptionAddonId },
      relations: { addon: true },
    });
    const addon = row?.addon;

    if (!row || !addon?.metricsScriptTemplate) return;

    const items = await this.subscriptionItemsRepository.findBySubscription(row.subscriptionId);

    for (const item of items) {
      // Reachable through a connected node agent, or over SSH (key and public IP known).
      if (
        item.provisioningStatus !== ProvisioningStatus.ACTIVE ||
        item.suspendedAt ||
        !(await this.nodeExecution.canExecute(item))
      ) {
        continue;
      }

      const env: Record<string, string> = {};

      for (const [key, value] of Object.entries(row.configSnapshot ?? {})) {
        if (value !== undefined && value !== null) env[key] = String(value);
      }

      const script = interpolateAddonScriptTemplate(
        addon.metricsScriptTemplate.trim(),
        env,
        parseAddonConfigFields(addon.configSchema).map((field) => field.key),
      );
      const collectedAt = new Date();
      const result = await this.nodeExecution.exec(item, script, {
        purpose: 'addon-metrics',
        timeoutMs: SCRIPT_TIMEOUT_MS,
      });

      if (result.code !== 0) {
        throw new Error(`exit code ${result.code}`);
      }

      const charts = parseMetricsScriptOutput(result.stdout, collectedAt);

      await this.samplesRepository.insertMany(
        charts.flatMap((chart) =>
          chart.series.flatMap((series) =>
            series.points.map(([, value]) => ({
              subscriptionId: row.subscriptionId,
              itemId: item.id,
              subscriptionAddonId: row.id,
              chartKey: chart.key,
              chartTitle: chart.title,
              unit: chart.unit,
              seriesKey: series.key,
              seriesLabel: series.label,
              value,
              collectedAt,
            })),
          ),
        ),
      );
    }
  }

  private retentionDays(): number {
    const parsed = Number.parseInt(process.env.BILLING_ADDON_METRICS_RETENTION_DAYS ?? '', 10);

    return Number.isFinite(parsed) && parsed >= 1 ? Math.min(parsed, 365) : DEFAULT_RETENTION_DAYS;
  }
}
