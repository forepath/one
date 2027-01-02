import type { AddonMetricSampleEntity } from './addon-metric-sample.entity';
import { chartsFromSamples } from './metric-charts.utils';

const sample = (chartKey: string, seriesKey: string, minute: number, value: number, chartTitle = chartKey) =>
  ({
    chartKey,
    chartTitle,
    unit: 'count',
    seriesKey,
    seriesLabel: seriesKey.toUpperCase(),
    value,
    collectedAt: new Date(minute * 60_000),
  }) as AddonMetricSampleEntity;

describe('chartsFromSamples', () => {
  it('groups samples by chart and series, with the latest title', () => {
    const charts = chartsFromSamples([
      sample('hits', 'a', 1, 5),
      sample('hits', 'b', 1, 7),
      sample('hits', 'a', 2, 6, 'Hits per minute'),
      sample('size', 'a', 1, 1),
    ]);

    expect(charts).toHaveLength(2);
    expect(charts[0]).toMatchObject({
      key: 'hits',
      title: 'Hits per minute',
      series: [
        {
          key: 'a',
          label: 'A',
          points: [
            [60_000, 5],
            [120_000, 6],
          ],
        },
        { key: 'b', label: 'B', points: [[60_000, 7]] },
      ],
    });
  });

  it('has no charts without samples', () => {
    expect(chartsFromSamples([])).toEqual([]);
  });
});
