import { HETZNER_METRIC_CHARTS, mapHetznerMetrics } from './hetzner-metrics';

describe('mapHetznerMetrics', () => {
  it('maps the Hetzner time series onto the standard charts (seconds → ms, strings → numbers)', () => {
    const charts = mapHetznerMetrics({
      cpu: {
        values: [
          [1797245940, '1.43'],
          [1797246000, '6.77'],
        ],
      },
      'network.0.bandwidth.in': { values: [[1797245940, '24.4']] },
      'network.0.bandwidth.out': { values: [[1797245940, '19.8']] },
      'disk.0.iops.read': { values: [[1797245940, 'NaN']] },
    });

    expect(charts.map((c) => c.key)).toEqual(['cpu', 'network-bandwidth']);
    expect(charts[0]).toEqual({
      key: 'cpu',
      title: 'CPU',
      unit: 'percent',
      series: [
        {
          key: 'cpu',
          label: 'CPU',
          points: [
            [1797245940000, 1.43],
            [1797246000000, 6.77],
          ],
        },
      ],
    });
    expect(charts[1]?.unit).toBe('bytes_per_second');
    expect(charts[1]?.series.map((s) => s.key)).toEqual(['in', 'out']);
  });

  it('returns the charts without points until there is data', () => {
    const charts = mapHetznerMetrics(undefined);

    expect(charts.map((c) => c.key)).toEqual(HETZNER_METRIC_CHARTS.map((c) => c.key));
    expect(charts.flatMap((c) => c.series).every((s) => s.points.length === 0)).toBe(true);
  });
});
