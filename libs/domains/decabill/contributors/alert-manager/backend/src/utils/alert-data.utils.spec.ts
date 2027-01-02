import type { MetricChart, ServiceMetricsSource } from '@forepath/decabill/backend/util-contributor-host';

import {
  chartPoints,
  orderedSignalSources,
  pointsSince,
  ratioPoints,
  resolveSignal,
  signalPoints,
} from './alert-data.utils';
import { aggregatePoints } from './alert-state.utils';

const NOW = new Date('2026-12-31T12:00:00Z');
const at = (minutes: number): Date => new Date(NOW.getTime() + minutes * 60_000);
const sampled = (sourceType: ServiceMetricsSource['sourceType'], minutesAgo: number[]): ServiceMetricsSource => ({
  sourceType,
  sourceKey: sourceType === 'addon' ? 'alert-manager' : sourceType,
  title: sourceType,
  status: 'ok',
  charts: [
    {
      key: 'cpu',
      title: 'CPU',
      unit: 'percent',
      series: [{ key: 'usage', label: 'Usage', points: minutesAgo.map((ago) => [at(-ago).getTime(), ago]) }],
    } as MetricChart,
  ],
});

describe('alert data', () => {
  const t = NOW.getTime();
  const chart = (key: string, unit: string, series: Record<string, Array<[number, number]>>): MetricChart =>
    ({
      key,
      title: key,
      unit,
      series: Object.entries(series).map(([entry, points]) => ({ key: entry, label: entry, points })),
    }) as MetricChart;
  const source = (sourceType: string, sourceKey: string, charts: MetricChart[]): ServiceMetricsSource =>
    ({ sourceType, sourceKey, title: sourceKey, status: 'ok', charts }) as ServiceMetricsSource;

  it('finds signals under the keys of every source', () => {
    expect(signalPoints([chart('cpu', 'percent', { cpu: [[t, 1]] })], 'cpu_percent')).toEqual([[t, 1]]);
    expect(signalPoints([chart('network-bandwidth', 'bytes_per_second', { in: [[t, 2]] })], 'network_in')).toEqual([
      [t, 2],
    ]);
    expect(
      signalPoints([chart('memory', 'bytes', { used: [[t, 50]], total: [[t - 1, 200]] })], 'memory_percent'),
    ).toEqual([[t, 25]]);
    expect(signalPoints([chart('cpu', 'count', { cpu: [[t, 1]] })], 'cpu_percent')).toBeNull();
  });

  it('uses the total that applied at the time', () => {
    const used: Array<[number, number]> = [
      [1, 5],
      [3, 5],
    ];
    const total: Array<[number, number]> = [
      [0, 10],
      [2, 20],
    ];

    expect(ratioPoints(used, total)).toEqual([
      [1, 50],
      [3, 25],
    ]);
    expect(ratioPoints([[1, 5]], [[0, 0]])).toEqual([]);
  });

  it('prefers the node agent, then own samples, then the provider, and only sources with recent values', () => {
    const cpu = (value: number, minutesAgo: number) =>
      chart('cpu', 'percent', { usage: [[t - minutesAgo * 60_000, value]] });
    const agent = source('node-agent', 'node-agent', [cpu(1, 2)]);
    const staleAgent = source('node-agent', 'node-agent', [cpu(1, 60)]);
    const own = source('addon', 'alert-manager', [cpu(2, 4)]);
    const provider = source('provider', 'hetzner', [cpu(3, 4)]);
    const foreign = source('addon', 'other', [cpu(4, 1)]);

    expect(orderedSignalSources([provider, foreign, own, agent])).toEqual([agent, own, provider]);
    expect(resolveSignal([provider, own, agent], 'cpu_percent', NOW, 5)?.[0]?.[1]).toBe(1);
    expect(resolveSignal([provider, own, staleAgent], 'cpu_percent', NOW, 5)?.[0]?.[1]).toBe(2);
    expect(resolveSignal([foreign], 'cpu_percent', NOW, 5)).toBeNull();
  });

  it('reads one series of a chart', () => {
    const sources = [source('provider', 'hetzner', [chart('disk', 'ops_per_second', { read: [[t, 7]] })])];

    expect(chartPoints(sources, { sourceKey: 'hetzner', chartKey: 'disk', seriesKey: 'read' }, NOW, 5)).toEqual({
      points: [[t, 7]],
      unit: 'ops_per_second',
    });
    expect(chartPoints(sources, { sourceKey: 'hetzner', chartKey: 'disk', seriesKey: 'x' }, NOW, 5)).toBeNull();
  });
});

describe('time window', () => {
  it.each([
    ['node-agent', [6, 5, 4, 0], [5, 4, 0]],
    ['addon', [13, 12, 4], [12, 4]],
    ['provider', [16, 15, 4], [15, 4]],
  ] as const)('is at least as long as the distance of the samples of %s', (type, ages, expected) => {
    const { charts } = sampled(type, [...ages]);
    const points = charts[0]?.series[0]?.points ?? [];

    expect(pointsSince(points, NOW, 5, sampled(type, [])).map(([, age]) => age)).toEqual(expected);
  });

  it('keeps longer windows and leaves values of the future out', () => {
    const points: Array<[number, number]> = [
      [at(-61).getTime(), 1],
      [at(-60).getTime(), 2],
      [at(1).getTime(), 3],
    ];

    expect(pointsSince(points, NOW, 60, sampled('node-agent', []))).toEqual([points[1]]);
  });

  it('averages only what is inside', () => {
    const points = resolveSignal([sampled('node-agent', [30, 10, 4])], 'cpu_percent', NOW, 15);

    expect(aggregatePoints(points ?? [], 'avg')).toBe(7);
  });

  it('applies to charts as well', () => {
    const ref = { sourceKey: 'provider', chartKey: 'cpu', seriesKey: 'usage' };

    expect(chartPoints([sampled('provider', [40, 10])], ref, NOW, 5)?.points).toEqual([[at(-10).getTime(), 10]]);
    expect(chartPoints([sampled('provider', [40])], ref, NOW, 5)).toEqual({ points: [], unit: 'percent' });
    expect(chartPoints([], ref, NOW, 5)).toBeNull();
  });
});
