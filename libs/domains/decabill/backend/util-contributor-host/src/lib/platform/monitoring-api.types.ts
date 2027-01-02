import type { DeclaredAlertRule } from '../metrics/alert-rules.types';
import type { MetricRange, MetricSourceType, ServiceMetricsSource } from '../metrics/service-metrics.types';

import type { SubscriptionRecord } from './service-records.types';

/** Which sources to read, with the key as in {@link ServiceMetricsSource}. The others are not asked at all. */
export type MetricSourceFilter = (sourceType: MetricSourceType, sourceKey: string) => boolean;

/** Usage of a meter in the current billing period. */
export interface ServiceMeterUsage {
  readonly key: string;
  readonly name: string;
  readonly unitLabel?: string | null;
  /** The add-on that the meter belongs to, missing for meters of the plan. */
  readonly addonName?: string;
  readonly aggregatedValue: number;
  /** What the price includes, 0 without any. */
  readonly effectiveIncludedUsage: number;
}

/** What is measured on services, whoever measures it. */
export interface ServiceMeasurementsApi {
  /** The charts of the provider, the node agent and the add-ons. Reading a provider costs a request to it. */
  readCharts(
    service: { subscriptionId: string; itemId: string },
    range: MetricRange,
    wants?: MetricSourceFilter,
  ): Promise<ServiceMetricsSource[]>;
  readMeters(subscription: SubscriptionRecord): Promise<ServiceMeterUsage[]>;
}

/** What contributors see of a provider of servers. */
export interface ProviderRecord {
  readonly displayName: string;
  readonly alertRules: readonly DeclaredAlertRule[];
  /** Whether it can be asked for the metrics of a server. */
  readonly hasServerMetrics: boolean;
}

/** The providers of this installation. */
export interface ProvidersApi {
  find(providerId: string): ProviderRecord | null;
}

/** The node agents that report the metrics of their server. */
export interface NodeAgentsApi {
  /** The services among these whose agent is enrolled. */
  findEnrolledServiceIds(serviceIds: readonly string[]): Promise<Set<string>>;
  /** When the agent of a service reported last within the period. */
  findLastReport(serviceId: string, from: Date, to: Date): Promise<Date | null>;
}
