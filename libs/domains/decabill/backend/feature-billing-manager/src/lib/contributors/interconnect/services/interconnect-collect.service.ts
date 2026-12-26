import { Injectable, Logger, Optional } from '@nestjs/common';

import { ProvisioningStatus, type SubscriptionItemEntity } from '../../../entities/subscription-item.entity';
import { AddonMetricSamplesRepository } from '../../../metrics/addon-metric-samples.repository';
import { chartsFromSamples } from '../../../metrics/service-metrics.service';
import type { MetricChart, MetricQuery } from '../../../metrics/service-metrics.types';
import { BillingNotificationSinkService } from '../../../notifications/billing-notification-sink.service';
import { SubscriptionAddonsRepository } from '../../../repositories/subscription-addons.repository';
import { SubscriptionItemsRepository } from '../../../repositories/subscription-items.repository';
import { SubscriptionsRepository } from '../../../repositories/subscriptions.repository';
import { NodeExecutionService } from '../../../services/node-execution.service';
import type { ContributorJobContext } from '../../../utils/contributor-job.types';
import {
  INTERCONNECT_MODULE_KEY,
  INTERCONNECT_NOTICE_LINK_DOWN,
  INTERCONNECT_RECOVERY_LINKS_UP,
} from '../constants/interconnect.constants';
import {
  interconnectChangeRetentionMs,
  interconnectCollectConcurrency,
  interconnectHandshakeStaleSeconds,
} from '../constants/interconnect.settings';
import type { InterconnectLinkEntity } from '../entities/interconnect-link.entity';
import type { InterconnectMemberEntity } from '../entities/interconnect-member.entity';
import { InterconnectChangesRepository } from '../repositories/interconnect-changes.repository';
import { InterconnectLinksRepository } from '../repositories/interconnect-links.repository';
import { InterconnectMembersRepository } from '../repositories/interconnect-members.repository';
import { InterconnectNetworksRepository } from '../repositories/interconnect-networks.repository';
import { InterconnectSummariesRepository } from '../repositories/interconnect-summaries.repository';
import { linkHealth, type InterconnectDetectResult } from '../utils/interconnect-detect.utils';

import { findInterconnectRow } from './interconnect-access.service';
import { InterconnectEventsService } from './interconnect-events.service';
import { InterconnectHostService } from './interconnect-host.service';
import { InterconnectPeeringsService } from './interconnect-peerings.service';
import { InterconnectReconcilerService } from './interconnect-reconciler.service';

export const INTERCONNECT_CHART_LINKS_UP = 'interconnect_links_up';
export const INTERCONNECT_CHART_HANDSHAKE_AGE = 'interconnect_handshake_age';
export const INTERCONNECT_CHART_RX = 'interconnect_rx';
export const INTERCONNECT_CHART_TX = 'interconnect_tx';

const CHART_TITLES = {
  [INTERCONNECT_CHART_LINKS_UP]: 'Interconnect links',
  [INTERCONNECT_CHART_RX]: 'Interconnect received',
  [INTERCONNECT_CHART_TX]: 'Interconnect sent',
  [INTERCONNECT_CHART_HANDSHAKE_AGE]: 'WireGuard handshake age (seconds)',
};
const emptySeries = (key: string, label: string) => ({ key, label, points: [] });
/** Charts shown empty until the first link reported samples. */
const PENDING_CHARTS: MetricChart[] = [
  {
    key: INTERCONNECT_CHART_LINKS_UP,
    title: CHART_TITLES[INTERCONNECT_CHART_LINKS_UP],
    unit: 'count',
    series: [emptySeries('up', 'Up'), emptySeries('total', 'Total')],
  },
  ...([INTERCONNECT_CHART_RX, INTERCONNECT_CHART_TX] as const).map(
    (key): MetricChart => ({
      key,
      title: CHART_TITLES[key],
      unit: 'bytes_per_second',
      series: [emptySeries('link', 'Link')],
    }),
  ),
  {
    key: INTERCONNECT_CHART_HANDSHAKE_AGE,
    title: CHART_TITLES[INTERCONNECT_CHART_HANDSHAKE_AGE],
    unit: 'count',
    series: [emptySeries('link', 'Link')],
  },
];

/**
 * Collect job (and the tab's refresh): link health per server (WireGuard handshakes, interface state, counters), host
 * facts (tooling, public key, WireGuard availability, FRR), drift detection (missing links force a host change), link
 * up / down events and notices, metric samples (30 days like script add-ons), invitation expiry and history retention.
 */
@Injectable()
export class InterconnectCollectService {
  private readonly logger = new Logger(InterconnectCollectService.name);
  /** Previous counters per item and interface (rates of the traffic charts). */
  private readonly counters = new Map<string, { at: number; rx: number; tx: number }>();

  constructor(
    private readonly membersRepository: InterconnectMembersRepository,
    private readonly linksRepository: InterconnectLinksRepository,
    private readonly networksRepository: InterconnectNetworksRepository,
    private readonly changesRepository: InterconnectChangesRepository,
    private readonly summariesRepository: InterconnectSummariesRepository,
    private readonly subscriptionsRepository: SubscriptionsRepository,
    private readonly subscriptionItemsRepository: SubscriptionItemsRepository,
    private readonly subscriptionAddonsRepository: SubscriptionAddonsRepository,
    private readonly samplesRepository: AddonMetricSamplesRepository,
    private readonly nodeExecution: NodeExecutionService,
    private readonly host: InterconnectHostService,
    private readonly reconciler: InterconnectReconcilerService,
    private readonly peerings: InterconnectPeeringsService,
    private readonly events: InterconnectEventsService,
    @Optional() private readonly notificationSink?: BillingNotificationSinkService,
  ) {}

  async collectTenant(ctx: ContributorJobContext): Promise<void> {
    const itemIds = await this.membersRepository.findDistinctItemIds();
    const items: SubscriptionItemEntity[] = [];

    for (const itemId of itemIds) {
      const member = (await this.membersRepository.findByItemId(itemId))[0];

      if (!member?.subscriptionId) continue;

      const item = await this.subscriptionItemsRepository.findByIdAndSubscriptionId(itemId, member.subscriptionId);

      if (
        item &&
        item.provisioningStatus === ProvisioningStatus.ACTIVE &&
        !item.suspendedAt &&
        item.providerReference?.trim() &&
        (await this.nodeExecution.canExecute(item))
      ) {
        items.push(item);
      }
    }

    let next = 0;

    await Promise.all(
      Array.from({ length: Math.max(1, Math.min(interconnectCollectConcurrency(), items.length)) }, async () => {
        while (next < items.length) {
          const item = items[next];

          next += 1;

          try {
            await this.collectItem(item);
          } catch (error: unknown) {
            this.logger.warn(`Interconnect collection of item ${item.id} failed: ${(error as Error).message}`);
          }
        }
      }),
    );

    await this.peerings.expirePending(ctx.now);
    await this.changesRepository.deleteFinishedOlderThan(new Date(ctx.now.getTime() - interconnectChangeRetentionMs()));
  }

  /** Live state of one server (throws when the server cannot be reached). */
  async collectItem(item: SubscriptionItemEntity): Promise<void> {
    if (!findInterconnectRow(await this.subscriptionAddonsRepository.findActiveBySubscriptionId(item.subscriptionId))) {
      return;
    }

    const detect = await this.host.detect(item);
    const now = new Date();
    const summary = await this.summariesRepository.findByItemId(item.id);
    const members = await this.membersRepository.findByItemId(item.id);
    const localIds = new Set(members.map((member) => member.id));
    const links = await this.linksRepository.findByMemberIds([...localIds]);
    const peers = new Map(
      (await this.membersRepository.findByIds(links.flatMap((link) => [link.memberAId, link.memberBId]))).map(
        (member) => [member.id, member],
      ),
    );
    const missing = links.some((link) => {
      const peer = peers.get(localIds.has(link.memberAId) ? link.memberBId : link.memberAId);

      return peer?.status === 'active' && !detect.links.some((entry) => entry.name === link.interfaceName);
    });
    const drift = summary?.toolingInstalled && links.length > 0 && (!detect.configured || missing);

    await this.summariesRepository.upsert(item.id, item.subscriptionId, {
      toolingInstalled: detect.toolingInstalled,
      ...(detect.publicKey ? { publicKey: detect.publicKey } : {}),
      wireguardAvailable: detect.wireguardAvailable,
      frrInstalled: detect.frr.installed,
      frrForeign: detect.frr.foreign,
      lastCollectedAt: now,
      ...(drift ? { appliedHash: null } : {}),
    });

    if (detect.publicKey && detect.publicKey !== summary?.publicKey) {
      await this.reconciler.updatePublicKey(item.id, detect.publicKey);
    }

    if (summary && summary.wireguardAvailable !== detect.wireguardAvailable) {
      this.reconciler.notifyWireguard(item, detect.wireguardAvailable);
    }

    // Changes that alter the desired host state (tooling, FRR, WireGuard availability) reconcile right away.
    const stateChanged =
      (!summary?.toolingInstalled && detect.toolingInstalled) ||
      (!!summary && summary.frrInstalled !== detect.frr.installed) ||
      (!!summary && summary.frrForeign !== detect.frr.foreign) ||
      (!!summary && summary.wireguardAvailable !== detect.wireguardAvailable);

    if (drift || stateChanged) this.reconciler.trigger([item.id]);

    await this.updateLinkHealth(item, links, localIds, peers, detect, now);
    await this.storeSamples(item, links, detect, now);
  }

  /** Charts of the service's Monitoring section (samples of the collect job, 30 days). */
  async getMetrics(subscriptionId: string, itemId: string, query: MetricQuery): Promise<MetricChart[]> {
    const row = findInterconnectRow(await this.subscriptionAddonsRepository.findActiveBySubscriptionId(subscriptionId));

    if (!row) return [];

    const samples = (await this.samplesRepository.findInWindow(row.id, query.from, query.to)).filter(
      (sample) => sample.itemId === itemId,
    );

    return samples.length > 0 ? chartsFromSamples(samples) : PENDING_CHARTS;
  }

  private async updateLinkHealth(
    item: SubscriptionItemEntity,
    links: readonly InterconnectLinkEntity[],
    localIds: ReadonlySet<string>,
    peers: ReadonlyMap<string, InterconnectMemberEntity>,
    detect: InterconnectDetectResult,
    now: Date,
  ): Promise<void> {
    const staleSeconds = interconnectHandshakeStaleSeconds();
    const nowSeconds = Math.floor(now.getTime() / 1000);
    const owner = (await this.subscriptionsRepository.findById(item.subscriptionId))?.userId ?? null;
    const networkOwners = new Map(
      (await this.networksRepository.findByIds([...new Set(links.map((link) => link.networkId))])).map((network) => [
        network.id,
        network.userId,
      ]),
    );
    let anyDown = false;
    let downStateChanged = false;

    for (const link of links) {
      // One end reports the link's health: side A, unless it is an external device.
      const aIsLocal = localIds.has(link.memberAId);
      const aIsExternal = peers.get(link.memberAId)?.kind === 'external';

      if (!(aIsLocal || aIsExternal)) continue;

      const health = linkHealth(link.interfaceName, detect, { nowSeconds, staleSeconds, transport: link.transport });
      const previous = await this.linksRepository.updateHealth(link.id, {
        status: health.status,
        lastCollectedAt: now,
        ...(health.lastHandshakeAt ? { lastHandshakeAt: health.lastHandshakeAt } : {}),
        ...(health.rxBytes !== null ? { rxBytes: health.rxBytes } : {}),
        ...(health.txBytes !== null ? { txBytes: health.txBytes } : {}),
      });

      if (health.status === 'down') anyDown = true;

      // The action center derives "links down" from the stored link status: refresh when it enters or leaves `down`.
      if (previous !== null && previous !== health.status && (previous === 'down' || health.status === 'down')) {
        downStateChanged = true;
      }

      const recipient = networkOwners.get(link.networkId) ?? owner;

      if (!recipient || previous === null || previous === health.status) continue;

      const data = {
        networkId: link.networkId,
        linkId: link.id,
        memberAId: link.memberAId,
        memberBId: link.memberBId,
        interfaceName: link.interfaceName,
        transport: link.transport,
        subscriptionId: item.subscriptionId,
        itemId: item.id,
      };

      if (previous === 'up' && health.status === 'down') {
        this.events.linkDown(recipient, data);
        this.notificationSink?.forModule(INTERCONNECT_MODULE_KEY, {
          subscriptionId: item.subscriptionId,
          itemId: item.id,
        })({
          code: INTERCONNECT_NOTICE_LINK_DOWN,
          severity: 'warning',
          params: { linkId: link.id, networkId: link.networkId, interfaceName: link.interfaceName },
          defaultMessage: {
            en: `The Interconnect link ${link.interfaceName} is down.`,
            de: `Die Interconnect-Verbindung ${link.interfaceName} ist unterbrochen.`,
          },
        });
      } else if (health.status === 'up') {
        this.events.linkUp(recipient, data);
      }
    }

    if (!anyDown) {
      this.notificationSink
        ?.forModule(INTERCONNECT_MODULE_KEY, { subscriptionId: item.subscriptionId, itemId: item.id })
        .resolve?.({ code: INTERCONNECT_NOTICE_LINK_DOWN, recovery: INTERCONNECT_RECOVERY_LINKS_UP });
    }

    if (downStateChanged) this.notificationSink?.signalStateChange();
  }

  private async storeSamples(
    item: SubscriptionItemEntity,
    links: readonly InterconnectLinkEntity[],
    detect: InterconnectDetectResult,
    now: Date,
  ): Promise<void> {
    const row = findInterconnectRow(
      await this.subscriptionAddonsRepository.findActiveBySubscriptionId(item.subscriptionId),
    );

    if (!row || links.length === 0) return;

    const nowSeconds = Math.floor(now.getTime() / 1000);
    const staleSeconds = interconnectHandshakeStaleSeconds();
    const base = {
      subscriptionId: item.subscriptionId,
      itemId: item.id,
      subscriptionAddonId: row.id,
      collectedAt: now,
    };
    const samples: Parameters<AddonMetricSamplesRepository['insertMany']>[0] = [];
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

    await this.samplesRepository.insertMany(samples);
  }
}
