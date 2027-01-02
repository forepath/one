import '@angular/localize/init';

import { NO_ERRORS_SCHEMA } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ServiceMetricsService } from '@forepath/decabill/frontend/data-access-billing-console';
import { of, Subject } from 'rxjs';

import { NO_CHART_LINES } from '../chart-lines/chart-lines.utils';
import { ServiceChartLinesService } from '../chart-lines/service-chart-lines.service';

import { renderMetricChart, ServiceMetricsSectionComponent } from './service-metrics-section.component';
import { formatMetricValue } from './service-metrics.format';

const CPU_LINES = {
  ...NO_CHART_LINES,
  listMetricLines: (_source: unknown, { key }: { key: string }) =>
    key === 'cpu' ? [{ id: 'r1', name: 'CPU high', severity: 'warning', value: 90 }] : [],
};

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
    expect(rendered.empty).toBe(false);
  });

  it('draws a chart without samples empty over the whole time range', () => {
    const [from, to] = ['2027-01-01T00:00:00Z', '2027-01-02T00:00:00Z'];
    const chart = {
      key: 'rx',
      title: 'Received',
      unit: 'bytes_per_second' as const,
      series: [{ key: 'link', label: 'Link', points: [] }],
    };
    const rendered = renderMetricChart(chart, { from, to });

    expect(rendered.empty).toBe(true);
    expect(rendered.xaxis).toMatchObject({ min: Date.parse(from), max: Date.parse(to) });
    expect(rendered.series).toEqual([
      {
        name: 'Link',
        data: [
          { x: Date.parse(from), y: null },
          { x: Date.parse(to), y: null },
        ],
      },
    ]);

    const label = (rendered.yaxis.labels as { formatter: (value: number) => string }).formatter;

    expect([label(0), label(2)]).toEqual(['0 B/s', '']);
    expect(renderMetricChart({ ...chart, unit: 'percent' }, { from, to }).yaxis.max).toBe(100);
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
        { sourceType: 'addon', sourceKey: 'script', title: 'Script', status: 'ok', charts: [] },
      ],
    };

    TestBed.configureTestingModule({
      imports: [ServiceMetricsSectionComponent],
      providers: [
        { provide: ServiceMetricsService, useValue: { getMetrics: () => of(response) } },
        { provide: ServiceChartLinesService, useValue: { lines: () => of(CPU_LINES) } },
      ],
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
    // Lines of contributors are in the charts they belong to.
    expect(charts.map((c) => c.annotations.yaxis?.map((line) => line.y))).toEqual([[90], [], [90]]);
    expect(fixture.componentInstance.notes().map((n) => n.sourceKey)).toEqual(['dns']);
    expect(fixture.componentInstance.pendingSources().map((n) => n.sourceKey)).toEqual(['script']);
  });

  it('keeps the place of the charts with empty ones until the first response arrives', () => {
    const response$ = new Subject<unknown>();

    TestBed.configureTestingModule({
      providers: [
        { provide: ServiceMetricsService, useValue: { getMetrics: () => response$ } },
        { provide: ServiceChartLinesService, useValue: { lines: () => of(NO_CHART_LINES) } },
      ],
    });
    TestBed.overrideComponent(ServiceMetricsSectionComponent, { set: { imports: [], schemas: [NO_ERRORS_SCHEMA] } });
    const fixture = TestBed.createComponent(ServiceMetricsSectionComponent);
    const count = (id: string) =>
      (fixture.nativeElement as HTMLElement).querySelectorAll(`[data-testid="${id}"]`).length;

    fixture.componentRef.setInput('subscriptionId', 's1');
    fixture.componentRef.setInput('itemId', 'i1');
    fixture.detectChanges();
    expect([count('service-metrics-placeholder'), count('service-metrics-loading')]).toEqual([4, 1]);

    response$.next({ range: '24h', from: '', to: '', sources: [] });
    fixture.detectChanges();
    expect([count('service-metrics-placeholder'), count('service-metrics-loading')]).toEqual([0, 0]);
  });
});
