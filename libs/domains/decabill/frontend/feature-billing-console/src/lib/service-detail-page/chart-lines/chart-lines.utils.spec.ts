import type { ChartLine, ServiceChartLines } from '@forepath/decabill/frontend/util-contributor-host';

import { chartLineAnnotations, joinChartLines, maxWithLines, NO_CHART_LINES } from './chart-lines.utils';

const line = (id: string): ChartLine => ({ id, name: 'High', severity: 'danger', value: 90 });
const source = { sourceType: 'provider', sourceKey: 'x' };
const chart = { key: 'cpu', unit: 'percent', series: [] };

describe('lines in charts', () => {
  it('keep lines above the data visible', () => {
    expect(maxWithLines(20, [line('a')])).toBeGreaterThan(90);
    expect(maxWithLines(200, [line('a')])).toBe(200);
    expect(chartLineAnnotations([line('a')]).yaxis?.[0]).toMatchObject({ y: 90, borderColor: 'var(--bs-danger)' });
  });

  it('come from every contributor', () => {
    const lines = (id: string): ServiceChartLines => ({
      listMetricLines: () => [line(id)],
      listMeterLines: () => [line(`${id}-meter`)],
    });
    const all = joinChartLines([lines('a'), NO_CHART_LINES, lines('b')]);

    expect(all.listMetricLines(source, chart).map(({ id }) => id)).toEqual(['a', 'b']);
    expect(all.listMeterLines({ key: 'm', aggregator: 'max' }).map(({ id }) => id)).toEqual(['a-meter', 'b-meter']);
  });
});
