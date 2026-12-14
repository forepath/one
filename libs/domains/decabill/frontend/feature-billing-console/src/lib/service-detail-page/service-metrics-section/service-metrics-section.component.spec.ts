import '@angular/localize/init';

import { renderMetricChart } from './service-metrics-section.component';
import { formatMetricValue } from './service-metrics.format';

describe('service metrics rendering', () => {
  it('formats values per unit', () => {
    expect(formatMetricValue('percent', 6.77)).toBe('6.8%');
    expect(formatMetricValue('percent', 42)).toBe('42%');
    expect(formatMetricValue('bytes_per_second', 2048)).toBe('2.0 KB/s');
    expect(formatMetricValue('bytes', 3 * 1024 ** 3)).toBe('3.0 GB');
    expect(formatMetricValue('packets_per_second', 1500)).toBe('1.5k/s');
    expect(formatMetricValue('load', 0.5)).toBe('0.50');
    expect(formatMetricValue('count', null)).toBe('-');
  });

  it('renders a datetime chart with one Apex series per metric series', () => {
    const rendered = renderMetricChart({
      key: 'network-bandwidth',
      title: 'Network traffic',
      unit: 'bytes_per_second',
      series: [
        { key: 'in', label: 'Inbound', points: [[1000, 10]] },
        { key: 'out', label: 'Outbound', points: [[1000, 5]] },
      ],
    });

    expect(rendered.series).toEqual([
      { name: 'Inbound', data: [{ x: 1000, y: 10 }] },
      { name: 'Outbound', data: [{ x: 1000, y: 5 }] },
    ]);
    expect(rendered.xaxis.type).toBe('datetime');
    expect(rendered.legend.show).toBe(true);
    expect(rendered.colors).toHaveLength(2);
  });
});
