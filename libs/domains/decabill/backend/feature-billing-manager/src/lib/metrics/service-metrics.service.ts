import { ForbiddenException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';

import {
  CustomerCloudCredentialsService,
  resolveItemCredentials,
} from '../cloud-accounts/services/customer-cloud-credentials.service';
import type { SubscriptionAddonEntity } from '../entities/subscription-addon.entity';
import type { SubscriptionItemEntity } from '../entities/subscription-item.entity';
import { NodeAgentMetricSamplesRepository } from '../node-agents/repositories/node-agent-misc.repositories';
import { NodeAgentsRepository } from '../node-agents/repositories/node-agents.repository';
import { nodeAgentChartsFromSamples } from '../node-agents/utils/node-agent-metrics.utils';
import { BillingNotificationSinkService } from '../notifications/billing-notification-sink.service';
import { SubscriptionAddonsRepository } from '../repositories/subscription-addons.repository';
import { SubscriptionItemsRepository } from '../repositories/subscription-items.repository';
import { SubscriptionsRepository } from '../repositories/subscriptions.repository';
import { AddonModuleRegistryService } from '../services/addon-module-registry.service';
import { ProviderModuleRegistryService } from '../services/provider-module-registry.service';
import { ProviderRegistryService } from '../services/provider-registry.service';
import { SUSPENDED_SERVICE_MESSAGE } from '../services/service-suspension.service';
import { resolveItemProvider } from '../utils/provider-selection.utils';
import { isLiveAccessibleSubscriptionStatus } from '../utils/subscription-live-access.utils';

import type { AddonMetricSampleEntity } from './addon-metric-sample.entity';
import { AddonMetricSamplesRepository } from './addon-metric-samples.repository';
import type {
  MetricChart,
  MetricQuery,
  MetricRange,
  MetricSourceType,
  ServiceMetricsResponse,
  ServiceMetricsSource,
} from './service-metrics.types';
import { buildMetricQuery, METRICS_SOURCE_UNAVAILABLE, sanitizeMetricCharts } from './service-metrics.utils';

const SOURCE_TIMEOUT_MS = 20_000;
const CACHE_TTL_MS = 60_000;
const CACHE_MAX_ENTRIES = 500;

export interface ServiceMetricsActor {
  userId?: string;
  asAdmin?: boolean;
}

/** Which sources to read (key as in `ServiceMetricsSource`); sources left out are not asked at all. */
export type ServiceMetricsSourceFilter = (sourceType: MetricSourceType, sourceKey: string) => boolean;

/** Script add-on samples (one row per series and run) as standard charts. Exported for tests. */
export function chartsFromSamples(samples: AddonMetricSampleEntity[]): MetricChart[] {
  const charts = new Map<string, MetricChart & { seriesMap: Map<string, Array<[number, number]>> }>();

  for (const sample of samples) {
    let chart = charts.get(sample.chartKey);

    if (!chart) {
      chart = {
        key: sample.chartKey,
        title: sample.chartTitle,
        unit: sample.unit as never,
        series: [],
        seriesMap: new Map(),
      };
      charts.set(sample.chartKey, chart);
    }

    chart.title = sample.chartTitle;

    if (!chart.seriesMap.has(sample.seriesKey)) {
      chart.seriesMap.set(sample.seriesKey, []);
      chart.series.push({ key: sample.seriesKey, label: sample.seriesLabel, points: [] });
    }

    chart.seriesMap.get(sample.seriesKey)?.push([sample.collectedAt.getTime(), sample.value]);
  }

  return sanitizeMetricCharts(
    [...charts.values()].map(({ seriesMap, ...chart }) => ({
      ...chart,
      series: chart.series.map((series) => ({ ...series, points: seriesMap.get(series.key) ?? [] })),
    })),
  );
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Metrics source timed out')), ms);

    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

/**
 * Standard metrics of a service: the provider's server metrics (live, cached for a minute) plus every active add-on
 * that delivers metrics (module hook or stored script samples). A failing source is reported as unavailable and never
 * fails the response; customers get a generic reason, admins the provider's message.
 */
@Injectable()
export class ServiceMetricsService {
  private readonly logger = new Logger(ServiceMetricsService.name);
  private readonly providerCache = new Map<string, { expires: number; charts: MetricChart[] }>();

  constructor(
    private readonly subscriptionsRepository: SubscriptionsRepository,
    private readonly subscriptionItemsRepository: SubscriptionItemsRepository,
    private readonly subscriptionAddonsRepository: SubscriptionAddonsRepository,
    private readonly providerModules: ProviderModuleRegistryService,
    private readonly providerRegistry: ProviderRegistryService,
    private readonly addonModules: AddonModuleRegistryService,
    private readonly samplesRepository: AddonMetricSamplesRepository,
    @Optional() private readonly nodeAgentSamples?: NodeAgentMetricSamplesRepository,
    @Optional() private readonly nodeAgents?: NodeAgentsRepository,
    @Optional() private readonly notificationSink?: BillingNotificationSinkService,
    @Optional() private readonly cloudCredentials?: CustomerCloudCredentialsService,
  ) {}

  async getMetrics(
    subscriptionId: string,
    itemId: string,
    actor: ServiceMetricsActor,
    range: MetricRange,
    wants: ServiceMetricsSourceFilter = () => true,
  ): Promise<ServiceMetricsResponse> {
    const { item, addons } = await this.assertAccess(subscriptionId, itemId, actor);
    const query = buildMetricQuery(range);
    const sources: ServiceMetricsSource[] = [];
    const providerSource = wants('provider', resolveItemProvider(item) ?? '')
      ? await this.providerSource(item, query, actor.asAdmin === true)
      : null;

    if (providerSource) sources.push(providerSource);

    const hostSource = wants('node-agent', 'node-agent')
      ? await this.nodeAgentSource(item.id, query, actor.asAdmin === true)
      : null;

    if (hostSource) sources.push(hostSource);

    for (const row of addons) {
      if (!wants('addon', row.addon?.key ?? '')) continue;

      const source = await this.addonSource(row, item, query, actor.asAdmin === true);

      if (source) sources.push(source);
    }

    return { range, from: query.from.toISOString(), to: query.to.toISOString(), sources };
  }

  /** Host metrics reported by the node agent (only for services that have an enrolled agent). */
  private async nodeAgentSource(
    itemId: string,
    query: MetricQuery,
    asAdmin: boolean,
  ): Promise<ServiceMetricsSource | null> {
    if (!this.nodeAgents || !this.nodeAgentSamples) return null;

    const title = 'Node agent';

    try {
      const agent = await this.nodeAgents.findForItem(itemId);

      if (!agent || agent.status !== 'enrolled') return null;

      const samples = await this.nodeAgentSamples.findInRange(itemId, query.from, query.to);

      return {
        sourceType: 'node-agent',
        sourceKey: 'node-agent',
        title,
        status: 'ok',
        charts: nodeAgentChartsFromSamples(samples),
      };
    } catch (error) {
      return this.unavailable('node-agent', 'node-agent', title, error, asAdmin);
    }
  }

  private async assertAccess(
    subscriptionId: string,
    itemId: string,
    actor: ServiceMetricsActor,
  ): Promise<{ item: SubscriptionItemEntity; addons: SubscriptionAddonEntity[] }> {
    const subscription = await this.subscriptionsRepository.findByIdOrThrow(subscriptionId);

    if (!actor.asAdmin && (!actor.userId || subscription.userId !== actor.userId)) {
      throw new NotFoundException(`Subscription item ${itemId} not found`);
    }

    if (!isLiveAccessibleSubscriptionStatus(subscription.status)) {
      throw new NotFoundException(`Subscription item ${itemId} not found`);
    }

    const item = await this.subscriptionItemsRepository.findByIdAndSubscriptionId(itemId, subscriptionId);

    if (!item) {
      throw new NotFoundException(`Subscription item ${itemId} not found`);
    }

    if (item.suspendedAt && !actor.asAdmin) {
      throw new ForbiddenException(SUSPENDED_SERVICE_MESSAGE);
    }

    const addons = (await this.subscriptionAddonsRepository.findActiveBySubscriptionId(subscriptionId)).filter(
      (row) => row.status === 'active' && row.addon,
    );

    return { item, addons };
  }

  private async providerSource(
    item: SubscriptionItemEntity,
    query: ReturnType<typeof buildMetricQuery>,
    asAdmin: boolean,
  ): Promise<ServiceMetricsSource | null> {
    const provider = resolveItemProvider(item);
    const module = provider ? this.providerModules.get(provider) : undefined;

    if (!provider || !module?.getServerMetrics || !item.providerReference) {
      return null;
    }

    const title = this.providerRegistry.getProvider(provider)?.displayName ?? provider;
    const cacheKey = `${item.id}:${query.range}`;
    const cached = this.providerCache.get(cacheKey);

    if (cached && cached.expires > Date.now()) {
      return { sourceType: 'provider', sourceKey: provider, title, status: 'ok', charts: cached.charts };
    }

    try {
      const credentials = await resolveItemCredentials(this.cloudCredentials, item, provider);
      const charts = sanitizeMetricCharts(
        await withTimeout(module.getServerMetrics(item.providerReference, query, credentials), SOURCE_TIMEOUT_MS),
        query,
      );

      this.remember(cacheKey, charts);

      return { sourceType: 'provider', sourceKey: provider, title, status: 'ok', charts };
    } catch (error) {
      this.logger.warn(`Server metrics of ${provider} for item ${item.id} unavailable: ${(error as Error).message}`);

      return this.unavailable('provider', provider, title, error, asAdmin);
    }
  }

  private async addonSource(
    row: SubscriptionAddonEntity,
    item: SubscriptionItemEntity,
    query: ReturnType<typeof buildMetricQuery>,
    asAdmin: boolean,
  ): Promise<ServiceMetricsSource | null> {
    const addon = row.addon;

    if (!addon) return null;

    const title = addon.name ?? row.addonNameSnapshot ?? addon.key;
    const sourceKey = addon.key;

    try {
      if (addon.implementationType === 'module') {
        const module = addon.moduleKey ? this.addonModules.get(addon.moduleKey) : undefined;

        if (!module?.getMetrics) return null;

        const charts = sanitizeMetricCharts(
          await withTimeout(
            module.getMetrics(
              {
                subscriptionId: row.subscriptionId,
                subscriptionItemId: item.id,
                addonId: addon.id,
                addonKey: addon.key,
                provider: resolveItemProvider(item) ?? '',
                providerReference: item.providerReference,
                configSnapshot: row.configSnapshot,
                hostname: item.hostname,
                notify: addon.moduleKey
                  ? this.notificationSink?.forModule(addon.moduleKey, {
                      subscriptionId: row.subscriptionId,
                      itemId: item.id,
                    })
                  : undefined,
              },
              query,
            ),
            SOURCE_TIMEOUT_MS,
          ),
          query,
        );

        return { sourceType: 'addon', sourceKey, title, status: 'ok', charts };
      }

      if (addon.implementationType === 'script' && addon.metricsScriptTemplate?.trim()) {
        const samples = await this.samplesRepository.findInWindow(row.id, query.from, query.to);

        return { sourceType: 'addon', sourceKey, title, status: 'ok', charts: chartsFromSamples(samples) };
      }

      return null;
    } catch (error) {
      this.logger.warn(`Metrics of add-on ${addon.key} (${row.id}) unavailable: ${(error as Error).message}`);

      return this.unavailable('addon', sourceKey, title, error, asAdmin);
    }
  }

  private unavailable(
    sourceType: ServiceMetricsSource['sourceType'],
    sourceKey: string,
    title: string,
    error: unknown,
    asAdmin: boolean,
  ): ServiceMetricsSource {
    const message = error instanceof Error ? error.message.slice(0, 200) : '';

    return {
      sourceType,
      sourceKey,
      title,
      status: 'unavailable',
      reason: asAdmin && message ? message : METRICS_SOURCE_UNAVAILABLE,
      charts: [],
    };
  }

  private remember(key: string, charts: MetricChart[]): void {
    if (this.providerCache.size >= CACHE_MAX_ENTRIES) {
      const oldest = this.providerCache.keys().next().value;

      if (oldest !== undefined) this.providerCache.delete(oldest);
    }

    this.providerCache.set(key, { expires: Date.now() + CACHE_TTL_MS, charts });
  }
}
