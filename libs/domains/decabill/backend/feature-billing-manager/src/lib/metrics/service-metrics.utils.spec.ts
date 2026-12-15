import { buildMetricQuery, downsamplePoints, isMetricRange, sanitizeMetricCharts } from './service-metrics.utils';

describe('service-metrics.utils', () => {
  it('builds query windows with at least 60 s steps', () => {
    const now = new Date('2026-12-14T12:00:00Z');
    const q = buildMetricQuery('24h', now);

    expect(q.to).toEqual(now);
    expect(q.from.toISOString()).toBe('2026-12-13T12:00:00.000Z');
    expect(q.stepSeconds).toBe(480);
    expect(buildMetricQuery('1h', now).stepSeconds).toBe(60);
    expect(isMetricRange('7d')).toBe(true);
    expect(isMetricRange('1y')).toBe(false);
  });

  it('downsamples by averaging', () => {
    const points = Array.from({ length: 10 }, (_, i) => [i, i] as [number, number]);

    expect(downsamplePoints(points, 5)).toEqual([
      [1, 0.5],
      [3, 2.5],
      [5, 4.5],
      [7, 6.5],
      [9, 8.5],
    ]);
  });

  it('drops invalid charts, series and points and clamps to the window', () => {
    const charts = sanitizeMetricCharts(
      [
        {
          key: 'CPU',
          title: 'CPU\u0007',
          unit: 'percent',
          series: [
            {
              key: 'cpu',
              label: 'CPU',
              points: [
                [3, 1],
                [1, 'x'],
                [2, 5],
                [99, 1],
              ],
            },
          ],
        },
        { key: 'bad unit', title: 'x', unit: 'furlongs', series: [{ key: 'a', points: [[1, 1]] }] },
        { key: 'cpu', title: 'duplicate', unit: 'percent', series: [{ key: 'a', points: [[2, 1]] }] },
        { key: 'empty', title: 'x', unit: 'count', series: [] },
        'nonsense',
      ],
      { from: new Date(0), to: new Date(10) },
    );

    expect(charts).toEqual([
      {
        key: 'cpu',
        title: 'CPU ',
        unit: 'percent',
        series: [
          {
            key: 'cpu',
            label: 'CPU',
            points: [
              [2, 5],
              [3, 1],
            ],
          },
        ],
      },
    ]);
    expect(sanitizeMetricCharts({ not: 'an array' })).toEqual([]);
  });
});
