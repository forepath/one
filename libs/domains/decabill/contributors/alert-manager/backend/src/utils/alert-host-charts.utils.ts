import type { MetricChart, MetricSeries } from '@forepath/decabill/backend/util-contributor-host';
import type { HostMetricsSnapshot } from '@forepath/decabill/shared/util-node-agent-protocol';
import { chartsWithSamples } from '@forepath/shared/backend/util-cloud-providers';

import type { AlertCollectedSample } from '../types/alert-host-sample.types';

function series(
  key: string,
  label: string,
  samples: AlertCollectedSample[],
  pick: (m: HostMetricsSnapshot) => number | undefined,
): MetricSeries {
  const points: Array<[number, number]> = [];

  for (const sample of samples) {
    const value = pick(sample.metrics);

    if (typeof value === 'number' && Number.isFinite(value)) points.push([sample.collectedAt.getTime(), value]);
  }

  return { key, label, points };
}

/** Byte rates from cumulative counters; counter resets (reboots) produce no point. */
function rateSeries(
  key: string,
  label: string,
  samples: AlertCollectedSample[],
  pick: (m: HostMetricsSnapshot) => number | undefined,
): MetricSeries {
  const points: Array<[number, number]> = [];

  for (let i = 1; i < samples.length; i++) {
    const previous = pick(samples[i - 1].metrics);
    const current = pick(samples[i].metrics);
    const seconds = (samples[i].collectedAt.getTime() - samples[i - 1].collectedAt.getTime()) / 1000;

    if (previous === undefined || current === undefined || seconds <= 0 || current < previous) continue;

    points.push([samples[i].collectedAt.getTime(), (current - previous) / seconds]);
  }

  return { key, label, points };
}

/**
 * The same charts as from the node agent: CPU, memory, disk, load and network rates. Charts
 * without any point are left out, unless there is no sample at all (then all are returned empty).
 */
export function hostChartsFromSamples(samples: AlertCollectedSample[]): MetricChart[] {
  const charts: MetricChart[] = [
    { key: 'cpu', title: 'CPU', unit: 'percent', series: [series('usage', 'Usage', samples, (m) => m.cpuPercent)] },
    {
      key: 'memory',
      title: 'Memory',
      unit: 'bytes',
      series: [
        series('used', 'Used', samples, (m) => m.memoryUsedBytes),
        series('total', 'Total', samples, (m) => m.memoryTotalBytes),
      ],
    },
    {
      key: 'disk',
      title: 'Disk (/)',
      unit: 'bytes',
      series: [
        series('used', 'Used', samples, (m) => m.diskUsedBytes),
        series('total', 'Total', samples, (m) => m.diskTotalBytes),
      ],
    },
    {
      key: 'load',
      title: 'Load average',
      unit: 'load',
      series: [
        series('load1', '1 min', samples, (m) => m.load1),
        series('load5', '5 min', samples, (m) => m.load5),
        series('load15', '15 min', samples, (m) => m.load15),
      ],
    },
    {
      key: 'network',
      title: 'Network',
      unit: 'bytes_per_second',
      series: [
        rateSeries('rx', 'Received', samples, (m) => m.networkRxBytes),
        rateSeries('tx', 'Sent', samples, (m) => m.networkTxBytes),
      ],
    },
  ];

  return chartsWithSamples(charts);
}
