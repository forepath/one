import { chartsWithSamples } from '@forepath/shared/backend/util-cloud-providers';

import type { MetricChart, MetricUnit } from '../../metrics/service-metrics.types';

/** Hetzner `GET /servers/{id}/metrics` time series: `[unix seconds, "value"]`. */
export type HetznerTimeSeries = Record<string, { values?: Array<[number, string]> } | undefined>;

interface ChartSpec {
  key: string;
  title: string;
  unit: MetricUnit;
  series: Array<{ key: string; label: string; source: string }>;
}

/** Standard Hetzner set (no agent on the server needed). Hetzner reports CPU in percent of one core per vCPU. */
export const HETZNER_METRIC_CHARTS: readonly ChartSpec[] = [
  { key: 'cpu', title: 'CPU', unit: 'percent', series: [{ key: 'cpu', label: 'CPU', source: 'cpu' }] },
  {
    key: 'network-bandwidth',
    title: 'Network traffic',
    unit: 'bytes_per_second',
    series: [
      { key: 'in', label: 'Inbound', source: 'network.0.bandwidth.in' },
      { key: 'out', label: 'Outbound', source: 'network.0.bandwidth.out' },
    ],
  },
  {
    key: 'network-packets',
    title: 'Network packets',
    unit: 'packets_per_second',
    series: [
      { key: 'in', label: 'Inbound', source: 'network.0.pps.in' },
      { key: 'out', label: 'Outbound', source: 'network.0.pps.out' },
    ],
  },
  {
    key: 'disk-throughput',
    title: 'Disk throughput',
    unit: 'bytes_per_second',
    series: [
      { key: 'read', label: 'Read', source: 'disk.0.bandwidth.read' },
      { key: 'write', label: 'Write', source: 'disk.0.bandwidth.write' },
    ],
  },
  {
    key: 'disk-iops',
    title: 'Disk operations',
    unit: 'ops_per_second',
    series: [
      { key: 'read', label: 'Read', source: 'disk.0.iops.read' },
      { key: 'write', label: 'Write', source: 'disk.0.iops.write' },
    ],
  },
];

/** Hetzner metric types to request for the standard set. */
export const HETZNER_METRIC_TYPES = 'cpu,disk,network';

export function mapHetznerMetrics(timeSeries: HetznerTimeSeries | undefined): MetricChart[] {
  const charts = HETZNER_METRIC_CHARTS.map((spec) => ({
    key: spec.key,
    title: spec.title,
    unit: spec.unit,
    series: spec.series.map((s) => ({
      key: s.key,
      label: s.label,
      points: (timeSeries?.[s.source]?.values ?? [])
        .map(([ts, value]) => [Number(ts) * 1000, Number(value)] as [number, number])
        .filter(([ts, value]) => Number.isFinite(ts) && Number.isFinite(value)),
    })),
  }));

  return chartsWithSamples(charts);
}
