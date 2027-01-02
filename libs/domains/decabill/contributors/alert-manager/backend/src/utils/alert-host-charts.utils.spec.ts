import { hostChartsFromSamples } from './alert-host-charts.utils';

describe('charts of collected metrics', () => {
  const sample = (second: number, metrics: object): never =>
    ({ collectedAt: new Date(second * 1000), metrics: { at: second * 1000, ...metrics } }) as never;

  it('turn counters into rates, and nothing after a restart', () => {
    const charts = hostChartsFromSamples([
      sample(0, { cpuPercent: 5, networkRxBytes: 100 }),
      sample(10, { cpuPercent: 7, networkRxBytes: 300 }),
      sample(20, { networkRxBytes: 50 }),
    ]);

    expect(charts.map(({ key }) => key)).toEqual(['cpu', 'network']);
    expect(charts[0]?.series[0]?.points).toEqual([
      [0, 5],
      [10_000, 7],
    ]);
    expect(charts[1]?.series.find(({ key }) => key === 'rx')?.points).toEqual([[10_000, 20]]);
  });
});
