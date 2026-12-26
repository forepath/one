import { chartsWithSamples } from './cloud-metrics.util';

const chart = (key: string, ...points: number[][]) => ({
  key,
  series: points.map((values, index) => ({ key: `${index}`, points: values })),
});

describe('chartsWithSamples', () => {
  it('drops series and charts without samples when others have some', () => {
    expect(chartsWithSamples([chart('cpu', [1], []), chart('disk', [])])).toEqual([chart('cpu', [1])]);
  });

  it('keeps every chart with empty series while there is no sample at all', () => {
    const charts = [chart('cpu', []), chart('disk', [], [])];

    expect(chartsWithSamples(charts)).toEqual(charts);
  });
});
