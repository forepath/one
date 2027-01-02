import { cpuPercent, toMetricCharts } from './digital-ocean-metrics.utils';

describe('cpuPercent', () => {
  it('counts what was not idle between two samples', () => {
    expect(
      cpuPercent([
        {
          metric: { mode: 'idle' },
          values: [
            [100, '1000'],
            [160, '1045'],
            [220, '1045'],
          ],
        },
        {
          metric: { mode: 'user' },
          values: [
            [100, '200'],
            [160, '215'],
            [220, '215'],
          ],
        },
      ]),
    ).toEqual([[160_000, 25]]);
  });
});

describe('toMetricCharts', () => {
  const at = (value: string) => ({ values: [[100, value]] as Array<[number, string]> });

  it('turns megabits into bytes and leaves out what has no values', () => {
    const charts = toMetricCharts({ bandwidthIn: [at('8')], bandwidthOut: [at('1')], memoryTotal: [] });

    expect(charts.map(({ key }) => key)).toEqual(['network-bandwidth']);
    expect(charts[0].series.map(({ points }) => points)).toEqual([[[100_000, 1_000_000]], [[100_000, 125_000]]]);
  });

  it('counts what is used of memory and system disk', () => {
    const charts = toMetricCharts({
      memoryTotal: [at('1000')],
      memoryAvailable: [at('250')],
      filesystemSize: [
        { metric: { mountpoint: '/boot' }, ...at('10') },
        { metric: { mountpoint: '/' }, ...at('200') },
      ],
      filesystemFree: [
        { metric: { mountpoint: '/boot' }, ...at('1') },
        { metric: { mountpoint: '/' }, ...at('50') },
      ],
      load1: [at('0.5')],
    });

    expect(charts.map(({ key, series }) => [key, series.map(({ points }) => points[0][1])])).toEqual([
      ['memory', [75]],
      ['disk-usage', [75]],
      ['load', [0.5]],
    ]);
  });

  it('has all charts while there is no value at all', () => {
    expect(toMetricCharts({}).map(({ key }) => key)).toEqual([
      'cpu',
      'network-bandwidth',
      'memory',
      'disk-usage',
      'load',
    ]);
  });
});
