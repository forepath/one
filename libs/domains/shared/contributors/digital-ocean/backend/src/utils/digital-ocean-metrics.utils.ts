import { chartsWithSamples, type CloudMetricChart } from '@forepath/shared/backend/util-cloud-providers';

import { DIGITAL_OCEAN_BYTES_PER_MEGABIT } from '../constants/digital-ocean.constants';
import type { DigitalOceanMetricResult, DigitalOceanMetrics } from '../types/digital-ocean.types';

type Points = Array<[number, number]>;

export function toMetricCharts(metrics: DigitalOceanMetrics): CloudMetricChart[] {
  const first = (results: DigitalOceanMetricResult[] | undefined, scale?: number): Points =>
    toPoints(results?.[0]?.values, scale);

  return chartsWithSamples<CloudMetricChart>([
    {
      key: 'cpu',
      title: 'CPU',
      unit: 'percent',
      series: [{ key: 'cpu', label: 'CPU', points: cpuPercent(metrics.cpu) }],
    },
    {
      key: 'network-bandwidth',
      title: 'Network traffic (public)',
      unit: 'bytes_per_second',
      series: [
        { key: 'in', label: 'Inbound', points: first(metrics.bandwidthIn, DIGITAL_OCEAN_BYTES_PER_MEGABIT) },
        { key: 'out', label: 'Outbound', points: first(metrics.bandwidthOut, DIGITAL_OCEAN_BYTES_PER_MEGABIT) },
      ],
    },
    {
      key: 'memory',
      title: 'Memory used',
      unit: 'percent',
      series: [
        { key: 'used', label: 'Used', points: usedPercent(metrics.memoryTotal?.[0], metrics.memoryAvailable?.[0]) },
      ],
    },
    {
      key: 'disk-usage',
      title: 'Disk used (/)',
      unit: 'percent',
      series: [
        {
          key: 'used',
          label: 'Used',
          points: usedPercent(
            metrics.filesystemSize?.find(isRootFilesystem),
            metrics.filesystemFree?.find(isRootFilesystem),
          ),
        },
      ],
    },
    {
      key: 'load',
      title: 'Load average',
      unit: 'load',
      series: [
        { key: 'load1', label: '1 min', points: first(metrics.load1) },
        { key: 'load5', label: '5 min', points: first(metrics.load5) },
        { key: 'load15', label: '15 min', points: first(metrics.load15) },
      ],
    },
  ]);
}

/** The API counts seconds per mode since the start: busy is what did not go to `idle` between two samples. */
export function cpuPercent(results: readonly DigitalOceanMetricResult[] | undefined): Points {
  const samples = new Map<number, { total: number; idle: number }>();

  for (const { metric, values } of results ?? []) {
    for (const [time, value] of toPoints(values)) {
      const sample = samples.get(time) ?? { total: 0, idle: 0 };

      sample.total += value;

      if (metric?.['mode'] === 'idle') sample.idle += value;

      samples.set(time, sample);
    }
  }

  const sorted = [...samples].sort(([a], [b]) => a - b);

  return sorted.slice(1).flatMap(([time, { total, idle }], index): Points => {
    const before = sorted[index][1];
    const elapsed = total - before.total;

    return elapsed > 0 ? [[time, toPercent(1 - (idle - before.idle) / elapsed)]] : [];
  });
}

function usedPercent(total: DigitalOceanMetricResult | undefined, free: DigitalOceanMetricResult | undefined): Points {
  const sizes = new Map(toPoints(total?.values));

  return toPoints(free?.values).flatMap(([time, value]): Points => {
    const size = sizes.get(time);

    return size ? [[time, toPercent((size - value) / size)]] : [];
  });
}

function toPoints(values: Array<[number, string]> | undefined, scale = 1): Points {
  return (values ?? [])
    .map(([time, value]): [number, number] => [Number(time) * 1000, Number(value) * scale])
    .filter((point) => point.every(Number.isFinite));
}

function toPercent(share: number): number {
  return Math.min(100, Math.max(0, share * 100));
}

function isRootFilesystem({ metric }: DigitalOceanMetricResult): boolean {
  return (metric?.['mountpoint'] ?? '/') === '/';
}
