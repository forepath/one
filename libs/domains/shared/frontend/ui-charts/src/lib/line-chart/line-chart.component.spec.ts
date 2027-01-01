import { NO_ERRORS_SCHEMA } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { FpcLineChartComponent } from './line-chart.component';

describe('FpcLineChartComponent', () => {
  let fixture: ComponentFixture<FpcLineChartComponent>;
  const element = (selector: string): Record<string, unknown> | null => fixture.nativeElement.querySelector(selector);
  const set = (inputs: Record<string, unknown>): void => {
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);

    fixture.detectChanges();
  };

  beforeEach(() => {
    TestBed.overrideComponent(FpcLineChartComponent, { set: { imports: [], schemas: [NO_ERRORS_SCHEMA] } });
    fixture = TestBed.createComponent(FpcLineChartComponent);
    set({ categories: ['Jan', 'Feb'], series: [{ name: 'Turnover', data: [1, 2] }], emptyText: 'No data' });
  });

  it('draws one series as an area without legend', () => {
    const chart = element('apx-chart');

    expect(chart).toMatchObject({
      series: [{ name: 'Turnover', data: [1, 2] }],
      chart: { type: 'area', height: 240 },
      colors: ['var(--bs-primary)'],
      legend: { show: false },
      xaxis: { categories: ['Jan', 'Feb'] },
    });
    expect(fixture.nativeElement.style.minHeight).toBe('255px');
  });

  it('draws several lines with a legend, and zeros are data', () => {
    set({
      area: false,
      series: [
        { name: 'A', data: [0, 0] },
        { name: 'B', data: [0, null] },
      ],
    });

    expect(element('apx-chart')).toMatchObject({ chart: { type: 'line' }, legend: { position: 'bottom' } });
  });

  it('keeps the chart while it loads again', () => {
    set({ loading: true });
    expect(element('apx-chart')).not.toBeNull();

    set({ categories: [] });
    expect(element('apx-chart')).toBeNull();
    expect(element('fpc-empty-state')).not.toBeNull();
  });

  it('draws an empty chart of the same height without data', () => {
    set({ categories: [], height: 300 });

    expect(element('fpc-empty-chart')).toMatchObject({ message: 'No data', height: 300 });
  });
});
