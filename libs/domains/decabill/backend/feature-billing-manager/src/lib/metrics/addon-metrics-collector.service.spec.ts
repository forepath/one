import { parseMetricsScriptOutput } from './addon-metrics-collector.service';
import { chartsFromSamples } from './service-metrics.service';

describe('script add-on metrics', () => {
  const at = new Date('2026-12-14T12:00:00Z');

  it('parses the standard script output (one value per series)', () => {
    const charts = parseMetricsScriptOutput(
      'noise before\n{"charts":[{"key":"requests","title":"Requests","unit":"count","series":[{"key":"total","label":"Total","value":42}]},{"key":"bad","unit":"nope","series":[]}]}',
      at,
    );

    expect(charts).toEqual([
      {
        key: 'requests',
        title: 'Requests',
        unit: 'count',
        series: [{ key: 'total', label: 'Total', points: [[at.getTime(), 42]] }],
      },
    ]);
  });

  it('ignores invalid output', () => {
    expect(parseMetricsScriptOutput('not json', at)).toEqual([]);
    expect(parseMetricsScriptOutput('{"charts":{}}', at)).toEqual([]);
  });

  it('turns stored samples back into charts', () => {
    const sample = (seriesKey: string, value: number, minute: number) =>
      ({
        chartKey: 'requests',
        chartTitle: 'Requests',
        unit: 'count',
        seriesKey,
        seriesLabel: seriesKey.toUpperCase(),
        value,
        collectedAt: new Date(at.getTime() + minute * 60_000),
      }) as never;

    expect(chartsFromSamples([sample('ok', 1, 0), sample('err', 2, 0), sample('ok', 3, 5)])).toEqual([
      {
        key: 'requests',
        title: 'Requests',
        unit: 'count',
        series: [
          {
            key: 'ok',
            label: 'OK',
            points: [
              [at.getTime(), 1],
              [at.getTime() + 300_000, 3],
            ],
          },
          { key: 'err', label: 'ERR', points: [[at.getTime(), 2]] },
        ],
      },
    ]);
  });
});
