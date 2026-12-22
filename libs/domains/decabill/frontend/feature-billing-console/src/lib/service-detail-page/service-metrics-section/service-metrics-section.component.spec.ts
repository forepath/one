import '@angular/localize/init';

import { TestBed } from '@angular/core/testing';
import { ServiceMetricsService } from '@forepath/decabill/frontend/data-access-billing-console';
import { of } from 'rxjs';

import { renderMetricChart, ServiceMetricsSectionComponent } from './service-metrics-section.component';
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

describe('ServiceMetricsSectionComponent grid', () => {
  it('puts every chart of every source into one grid and keeps sources without charts as notes', async () => {
    const chart = (key: string, title: string) => ({
      key,
      title,
      unit: 'percent' as const,
      series: [{ key: 's', label: 'S', points: [[1000, 1]] as Array<[number, number]> }],
    });
    const response = {
      range: '24h',
      from: '',
      to: '',
      sources: [
        {
          sourceType: 'provider',
          sourceKey: 'hetzner',
          title: 'Hetzner',
          status: 'ok',
          charts: [chart('cpu', 'CPU'), chart('disk', 'Disk')],
        },
        {
          sourceType: 'node-agent',
          sourceKey: 'node-agent',
          title: 'Node agent',
          status: 'ok',
          charts: [chart('cpu', 'CPU')],
        },
        {
          sourceType: 'addon',
          sourceKey: 'dns',
          title: 'DNS',
          status: 'unavailable',
          reason: 'Not available',
          charts: [],
        },
      ],
    };

    TestBed.configureTestingModule({
      imports: [ServiceMetricsSectionComponent],
      providers: [{ provide: ServiceMetricsService, useValue: { getMetrics: () => of(response) } }],
    });
    const fixture = TestBed.createComponent(ServiceMetricsSectionComponent);

    fixture.componentInstance.subscriptionId = 's1';
    fixture.componentInstance.itemId = 'i1';
    fixture.componentInstance.ngOnChanges();

    const charts = fixture.componentInstance.gridCharts();

    // Plain chart titles; the source is a badge in front of them (provider metrics are the service's own).
    expect(charts.map((c) => [c.sourceLabel, c.title])).toEqual([
      ['Service', 'CPU'],
      ['Service', 'Disk'],
      ['Node agent', 'CPU'],
    ]);
    expect(new Set(charts.map((c) => c.trackKey)).size).toBe(3);
    expect(fixture.componentInstance.notes().map((n) => n.sourceKey)).toEqual(['dns']);
  });
});
