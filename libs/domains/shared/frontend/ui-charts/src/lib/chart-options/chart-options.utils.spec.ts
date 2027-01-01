import { chartColors, chartLegend, valueAxis, valueTooltip } from './chart-options.utils';

describe('chart options', () => {
  it('give one series the colour of the brand, and several ones of their own', () => {
    expect(chartColors([{}], false)).toEqual(['var(--bs-primary)']);
    expect(chartColors([{}, { color: 'red' }, {}], false)).toEqual(['#2a78d6', 'red', '#1baf7a']);
    expect(chartColors([{}, {}], true)[0]).toBe('#3987e5');
  });

  it('repeat colours after eight slices', () => {
    const colors = chartColors(
      Array.from({ length: 10 }, () => ({})),
      false,
    );

    expect(colors).toHaveLength(10);
    expect(colors[8]).toBe(colors[0]);
  });

  it('place the legend', () => {
    expect(chartLegend('none')).toEqual({ show: false });
    expect(chartLegend('top').position).toBe('top');
    expect(chartLegend('bottom').position).toBe('bottom');
  });

  it('use whole numbers for counts, and the format for other values', () => {
    const label = (axis: ReturnType<typeof valueAxis>, value: number): unknown =>
      (axis.labels?.formatter as (value: number) => unknown)(value);

    expect(label(valueAxis(null), 0.5)).toBe('');
    expect(label(valueAxis(null), 2)).toBe('2');
    expect(
      label(
        valueAxis((value) => `${value} €`),
        0.5,
      ),
    ).toBe('0.5 €');
  });

  it('show a gap in the tooltip as a dash', () => {
    const { formatter } = valueTooltip((value) => `${value} €`).y as { formatter: (value: number | null) => string };

    expect([formatter(3), formatter(null)]).toEqual(['3 €', '-']);
    expect(valueTooltip(null)).toEqual({});
  });
});
