import {
  METRIC_SAMPLES,
  type MetricChart,
  type MetricQuery,
  type MetricSample,
  type MetricSamplesApi,
  type ServiceRecord,
  SUBSCRIPTION_ADDONS,
  type SubscriptionAddonsApi,
} from '@forepath/decabill/backend/util-contributor-host';
import { Inject, Injectable } from '@nestjs/common';

import {
  CHART_TITLES,
  INTERCONNECT_CHART_HANDSHAKE_AGE,
  INTERCONNECT_CHART_LINKS_UP,
  INTERCONNECT_CHART_RX,
  INTERCONNECT_CHART_TX,
  PENDING_CHARTS,
} from '../../constants/interconnect-charts.constants';
import { INTERCONNECT_SETTINGS } from '../../constants/interconnect.settings';
import type { InterconnectLinkEntity } from '../../entities/interconnect-link.entity';
import type { InterconnectDetectResult } from '../../types/interconnect-detect.types';
import { findInterconnectRow } from '../../utils/interconnect-config.utils';
import { linkHealth } from '../../utils/interconnect-detect.utils';

/** Measured values of links for the charts. */
@Injectable()
export class InterconnectSamplesService {
  /** Previous counters per item and interface (rates of the traffic charts). */
  private readonly counters = new Map<string, { at: number; rx: number; tx: number }>();

  constructor(
    @Inject(SUBSCRIPTION_ADDONS) private readonly subscriptionAddons: SubscriptionAddonsApi,
    @Inject(METRIC_SAMPLES) private readonly metricSamples: MetricSamplesApi,
  ) {}

  /** Charts of the service's Monitoring section (samples of the collect job, 30 days). */
  async getMetrics(subscriptionId: string, itemId: string, query: MetricQuery): Promise<MetricChart[]> {
    const row = findInterconnectRow(await this.subscriptionAddons.findActiveBySubscriptionId(subscriptionId));

    if (!row) return [];

    const charts = await this.metricSamples.findCharts({ itemId, subscriptionAddonId: row.id }, query.from, query.to);

    return charts ?? PENDING_CHARTS;
  }

  async storeSamples(
    item: ServiceRecord,
    links: readonly InterconnectLinkEntity[],
    detect: InterconnectDetectResult,
    now: Date,
  ): Promise<void> {
    const row = findInterconnectRow(await this.subscriptionAddons.findActiveBySubscriptionId(item.subscriptionId));

    if (!row || links.length === 0) return;

    const nowSeconds = Math.floor(now.getTime() / 1000);
    const staleSeconds = INTERCONNECT_SETTINGS.values.handshakeStaleSeconds;
    const target = { subscriptionId: item.subscriptionId, itemId: item.id, subscriptionAddonId: row.id };
    const base = { collectedAt: now };
    const samples: MetricSample[] = [];
    let up = 0;

    for (const link of links.slice(0, 32)) {
      const health = linkHealth(link.interfaceName, detect, { nowSeconds, staleSeconds, transport: link.transport });

      if (health.status === 'up') up += 1;

      if (link.transport === 'wireguard' && health.lastHandshakeAt) {
        samples.push({
          ...base,
          chartKey: INTERCONNECT_CHART_HANDSHAKE_AGE,
          chartTitle: CHART_TITLES[INTERCONNECT_CHART_HANDSHAKE_AGE],
          unit: 'count',
          seriesKey: link.interfaceName,
          seriesLabel: link.interfaceName,
          value: Math.max(0, nowSeconds - Math.floor(health.lastHandshakeAt.getTime() / 1000)),
        });
      }

      if (health.rxBytes !== null && health.txBytes !== null) {
        const key = `${item.id}:${link.interfaceName}`;
        const previous = this.counters.get(key);

        this.counters.set(key, { at: now.getTime(), rx: health.rxBytes, tx: health.txBytes });

        const seconds = previous ? (now.getTime() - previous.at) / 1000 : 0;

        if (previous && seconds > 0 && health.rxBytes >= previous.rx && health.txBytes >= previous.tx) {
          samples.push(
            {
              ...base,
              chartKey: INTERCONNECT_CHART_RX,
              chartTitle: CHART_TITLES[INTERCONNECT_CHART_RX],
              unit: 'bytes_per_second',
              seriesKey: link.interfaceName,
              seriesLabel: link.interfaceName,
              value: (health.rxBytes - previous.rx) / seconds,
            },
            {
              ...base,
              chartKey: INTERCONNECT_CHART_TX,
              chartTitle: CHART_TITLES[INTERCONNECT_CHART_TX],
              unit: 'bytes_per_second',
              seriesKey: link.interfaceName,
              seriesLabel: link.interfaceName,
              value: (health.txBytes - previous.tx) / seconds,
            },
          );
        }
      }
    }

    samples.push(
      {
        ...base,
        chartKey: INTERCONNECT_CHART_LINKS_UP,
        chartTitle: CHART_TITLES[INTERCONNECT_CHART_LINKS_UP],
        unit: 'count',
        seriesKey: 'up',
        seriesLabel: 'Up',
        value: up,
      },
      {
        ...base,
        chartKey: INTERCONNECT_CHART_LINKS_UP,
        chartTitle: CHART_TITLES[INTERCONNECT_CHART_LINKS_UP],
        unit: 'count',
        seriesKey: 'total',
        seriesLabel: 'Total',
        value: links.length,
      },
    );

    await this.metricSamples.addSamples(target, samples);
  }
}
