import type { NetworkHostState } from '@decabill/network-manager-api';
import {
  METRIC_SAMPLES,
  type MetricChart,
  type MetricQuery,
  type MetricSamplesApi,
  type ServiceRecord,
  SUBSCRIPTION_ADDONS,
  type SubscriptionAddonRecord,
  type SubscriptionAddonsApi,
} from '@forepath/decabill/backend/util-contributor-host';
import { Inject, Injectable, Logger } from '@nestjs/common';

import { CHART_TITLES, PENDING_CHARTS, SERIES } from '../../constants/network-ips-charts.constants';
import { NETWORK_IPS_CHART_BLOCKED, NETWORK_IPS_CHART_EVENTS } from '../../constants/network-ips.constants';
import { NETWORK_MANAGER_MODULE_KEY } from '../../constants/network-manager.constants';
import type { NetworkManagerIpsEntity } from '../../entities/network-manager-ips.entity';
import { NetworkManagerIpsRepository } from '../../repositories/network-manager-ips.repository';
import type { IpsHostState } from '../../types/network-ips.types';
import { errorMessage } from '../../utils/network-errors.utils';

import { NetworkManagerIpsConfigService } from './network-manager-ips-config.service';
import { NetworkManagerIpsNoticesService } from './network-manager-ips-notices.service';

/** A repair that failed is not tried again at every collection. */
const REPAIR_PAUSE_MS = 6 * 3_600_000;

/** Regular check of IDS / IPS: counts for the charts, and a repair when the server lost the configuration. */
@Injectable()
export class NetworkManagerIpsCollectService {
  private readonly logger = new Logger(NetworkManagerIpsCollectService.name);
  private readonly repairPausedUntil = new Map<string, number>();

  constructor(
    @Inject(SUBSCRIPTION_ADDONS) private readonly subscriptionAddons: SubscriptionAddonsApi,
    @Inject(METRIC_SAMPLES) private readonly metricSamples: MetricSamplesApi,
    private readonly ipsConfig: NetworkManagerIpsConfigService,
    private readonly ipsNotices: NetworkManagerIpsNoticesService,
    private readonly ipsRepository: NetworkManagerIpsRepository,
  ) {}

  /**
   * Collect job: chart samples, and a repair when the server lost the configuration (someone removed the table or the
   * files, Fail2Ban stopped, or the networks that must never be blocked changed).
   */
  async collectItem(item: ServiceRecord, network: NetworkHostState): Promise<void> {
    const row = await this.ipsConfig.findCurrentRow(item.id);

    if (row?.status !== 'active') return;

    let ips = await this.ipsConfig.detect(item);
    const { config } = await this.ipsConfig.effectiveConfig(item.id, row);

    if (
      !this.ipsConfig.isIntact(ips, await this.ipsConfig.render(item.id, config, network, ips)) &&
      (this.repairPausedUntil.get(item.id) ?? 0) < Date.now()
    ) {
      try {
        await this.ipsConfig.apply(item.subscriptionId, item.id, {}, config, { access: 'internal', repair: true });
        this.repairPausedUntil.delete(item.id);
        ips = await this.ipsConfig.detect(item);
      } catch (error: unknown) {
        this.repairPausedUntil.set(item.id, Date.now() + REPAIR_PAUSE_MS);
        this.logger.warn(`IDS / IPS of item ${item.id} could not be repaired: ${errorMessage(error)}`);
      }
    }

    // Switched off meanwhile.
    if ((await this.ipsRepository.findByItemId(item.id))?.status !== 'active') return;

    this.ipsNotices.reportRunning(item, ips.active && ips.tableLoaded);
    await this.storeSamples(item, row, ips);
  }

  /** A new installation: a repair that failed before says nothing about it. */
  resumeRepairs(itemId: string): void {
    this.repairPausedUntil.delete(itemId);
  }

  async getMetrics(subscriptionId: string, itemId: string, query: MetricQuery): Promise<MetricChart[]> {
    const row = await this.ipsRepository.findByItemId(itemId);

    if (!row || row.subscriptionId !== subscriptionId || row.status === 'off') return [];

    const moduleRow = await this.findAddonRow(subscriptionId);

    if (!moduleRow) return [];

    const charts = await this.metricSamples.findCharts(
      { itemId, subscriptionAddonId: moduleRow.id },
      query.from,
      query.to,
    );

    return charts ?? PENDING_CHARTS;
  }

  /** Counts only. New attempts and blocks need two collections without a restart in between. */
  private async storeSamples(item: ServiceRecord, row: NetworkManagerIpsEntity, ips: IpsHostState): Promise<void> {
    const moduleRow = await this.findAddonRow(item.subscriptionId);

    if (!moduleRow || !ips.active) return;

    const total = (field: 'totalFailed' | 'totalBlocked' | 'currentlyBlocked'): number =>
      ips.jails.reduce((sum, jail) => sum + jail[field], 0);
    const counters = { epoch: ips.epoch, hash: ips.hash, failed: total('totalFailed'), blocked: total('totalBlocked') };
    const previous = row.counters;
    const comparable =
      !!previous &&
      previous.epoch === counters.epoch &&
      previous.hash === counters.hash &&
      previous.failed <= counters.failed &&
      previous.blocked <= counters.blocked;
    const base = {
      collectedAt: new Date(),
      unit: 'count' as const,
    };
    const sample = (
      chartKey: keyof typeof CHART_TITLES,
      series: { key: string; label: string },
      value: number,
    ): {
      chartKey: string;
      chartTitle: string;
      seriesKey: string;
      seriesLabel: string;
      value: number;
      collectedAt: Date;
      unit: 'count';
    } => ({
      ...base,
      chartKey,
      chartTitle: CHART_TITLES[chartKey],
      seriesKey: series.key,
      seriesLabel: series.label,
      value,
    });
    const target = { subscriptionId: item.subscriptionId, itemId: item.id, subscriptionAddonId: moduleRow.id };

    await this.metricSamples.addSamples(target, [
      sample(NETWORK_IPS_CHART_BLOCKED, SERIES.current, total('currentlyBlocked')),
      sample(NETWORK_IPS_CHART_EVENTS, SERIES.attempts, comparable ? counters.failed - previous.failed : 0),
      sample(NETWORK_IPS_CHART_EVENTS, SERIES.blocks, comparable ? counters.blocked - previous.blocked : 0),
    ]);
    await this.ipsRepository.saveCounters(item.id, counters);
  }

  private async findAddonRow(subscriptionId: string): Promise<SubscriptionAddonRecord | null> {
    return (
      (await this.subscriptionAddons.findActiveBySubscriptionId(subscriptionId)).find(
        (row) => row.status === 'active' && row.addon?.moduleKey === NETWORK_MANAGER_MODULE_KEY,
      ) ?? null
    );
  }
}
