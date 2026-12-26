import { chartsWithSamples } from '@forepath/shared/backend/util-cloud-providers';

import type { MetricChart, MetricSeries } from '../../metrics/service-metrics.types';

/** One Prometheus-style matrix result of the DigitalOcean monitoring API (`[unix seconds, "value"]`). */
export interface DigitalOceanMetricResult {
  metric?: Record<string, string>;
  values?: Array<[number, string]>;
}

export interface DigitalOceanMetricsInput {
  cpu?: DigitalOceanMetricResult[];
  bandwidthIn?: DigitalOceanMetricResult[];
  bandwidthOut?: DigitalOceanMetricResult[];
  memoryTotal?: DigitalOceanMetricResult[];
  memoryAvailable?: DigitalOceanMetricResult[];
  filesystemSize?: DigitalOceanMetricResult[];
  filesystemFree?: DigitalOceanMetricResult[];
  load1?: DigitalOceanMetricResult[];
  load5?: DigitalOceanMetricResult[];
  load15?: DigitalOceanMetricResult[];
}

/** Monitoring endpoints of the standard set (memory, disk and load need the do-agent on the droplet). */
export const DIGITALOCEAN_METRIC_REQUESTS: ReadonlyArray<{
  key: keyof DigitalOceanMetricsInput;
  path: string;
  params?: Record<string, string>;
}> = [
  { key: 'cpu', path: 'cpu' },
  { key: 'bandwidthIn', path: 'bandwidth', params: { interface: 'public', direction: 'inbound' } },
  { key: 'bandwidthOut', path: 'bandwidth', params: { interface: 'public', direction: 'outbound' } },
  { key: 'memoryTotal', path: 'memory_total' },
  { key: 'memoryAvailable', path: 'memory_available' },
  { key: 'filesystemSize', path: 'filesystem_size' },
  { key: 'filesystemFree', path: 'filesystem_free' },
  { key: 'load1', path: 'load_1' },
  { key: 'load5', path: 'load_5' },
  { key: 'load15', path: 'load_15' },
];

/** DigitalOcean reports bandwidth in megabits per second. */
const MBPS_TO_BYTES_PER_SECOND = 125_000;

function toPoints(values: Array<[number, string]> | undefined, scale = 1): Array<[number, number]> {
  return (values ?? [])
    .map(([ts, value]) => [Number(ts) * 1000, Number(value) * scale] as [number, number])
    .filter(([ts, value]) => Number.isFinite(ts) && Number.isFinite(value));
}

/** CPU busy percent from cumulative per-mode CPU seconds (busy = 1 − Δidle / Δtotal between samples). */
export function digitalOceanCpuPercent(results: DigitalOceanMetricResult[] | undefined): Array<[number, number]> {
  const totals = new Map<number, number>();
  const idle = new Map<number, number>();

  for (const result of results ?? []) {
    const isIdle = result.metric?.['mode'] === 'idle';

    for (const [ts, value] of toPoints(result.values)) {
      totals.set(ts, (totals.get(ts) ?? 0) + value);

      if (isIdle) idle.set(ts, (idle.get(ts) ?? 0) + value);
    }
  }

  const timestamps = [...totals.keys()].sort((a, b) => a - b);
  const points: Array<[number, number]> = [];

  for (let i = 1; i < timestamps.length; i++) {
    const current = timestamps[i] ?? 0;
    const previous = timestamps[i - 1] ?? 0;
    const deltaTotal = (totals.get(current) ?? 0) - (totals.get(previous) ?? 0);
    const deltaIdle = (idle.get(current) ?? 0) - (idle.get(previous) ?? 0);

    if (deltaTotal > 0) {
      points.push([current, Math.min(100, Math.max(0, (1 - deltaIdle / deltaTotal) * 100))]);
    }
  }

  return points;
}

/** Used percent from a total and an available/free series (same timestamps). */
function usedPercent(
  totalResults: DigitalOceanMetricResult[] | undefined,
  freeResults: DigitalOceanMetricResult[] | undefined,
  pick: (result: DigitalOceanMetricResult) => boolean = () => true,
): Array<[number, number]> {
  const total = new Map(toPoints(totalResults?.find(pick)?.values));
  const points: Array<[number, number]> = [];

  for (const [ts, free] of toPoints(freeResults?.find(pick)?.values)) {
    const size = total.get(ts);

    if (size && size > 0) points.push([ts, Math.min(100, Math.max(0, ((size - free) / size) * 100))]);
  }

  return points;
}

function series(key: string, label: string, points: Array<[number, number]>): MetricSeries[] {
  return [{ key, label, points }];
}

const isRootFilesystem = (result: DigitalOceanMetricResult): boolean => (result.metric?.['mountpoint'] ?? '/') === '/';

export function mapDigitalOceanMetrics(input: DigitalOceanMetricsInput): MetricChart[] {
  const charts: MetricChart[] = [
    { key: 'cpu', title: 'CPU', unit: 'percent', series: series('cpu', 'CPU', digitalOceanCpuPercent(input.cpu)) },
    {
      key: 'network-bandwidth',
      title: 'Network traffic (public)',
      unit: 'bytes_per_second',
      series: [
        ...series('in', 'Inbound', toPoints(input.bandwidthIn?.[0]?.values, MBPS_TO_BYTES_PER_SECOND)),
        ...series('out', 'Outbound', toPoints(input.bandwidthOut?.[0]?.values, MBPS_TO_BYTES_PER_SECOND)),
      ],
    },
    {
      key: 'memory',
      title: 'Memory used',
      unit: 'percent',
      series: series('used', 'Used', usedPercent(input.memoryTotal, input.memoryAvailable)),
    },
    {
      key: 'disk-usage',
      title: 'Disk used (/)',
      unit: 'percent',
      series: series('used', 'Used', usedPercent(input.filesystemSize, input.filesystemFree, isRootFilesystem)),
    },
    {
      key: 'load',
      title: 'Load average',
      unit: 'load',
      series: [
        ...series('load1', '1 min', toPoints(input.load1?.[0]?.values)),
        ...series('load5', '5 min', toPoints(input.load5?.[0]?.values)),
        ...series('load15', '15 min', toPoints(input.load15?.[0]?.values)),
      ],
    },
  ];

  return chartsWithSamples(charts);
}
