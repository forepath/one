import { NO_ERRORS_SCHEMA } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { FpcBarChartComponent } from './bar-chart.component';

describe('FpcBarChartComponent', () => {
  let fixture: ComponentFixture<FpcBarChartComponent>;
  const element = (selector: string): Record<string, unknown> | null => fixture.nativeElement.querySelector(selector);
  const set = (inputs: Record<string, unknown>): void => {
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);

    fixture.detectChanges();
  };

  beforeEach(() => {
    TestBed.overrideComponent(FpcBarChartComponent, { set: { imports: [], schemas: [NO_ERRORS_SCHEMA] } });
    fixture = TestBed.createComponent(FpcBarChartComponent);
    set({
      categories: ['Jan', 'Feb'],
      series: [
        { name: 'Income', data: [1, 2], color: 'green' },
        { name: 'Expense', data: [3, 0], color: 'red' },
      ],
      emptyText: 'No data',
    });
  });

  it('draws upright bars with the legend above', () => {
    expect(element('apx-chart')).toMatchObject({
      chart: { type: 'bar', height: 240, stacked: false },
      colors: ['green', 'red'],
      plotOptions: { bar: { columnWidth: '55%' } },
      legend: { position: 'top' },
    });
  });

  it('gives each horizontal bar its space', () => {
    set({ horizontal: true, axisFormat: (value: number) => `${value} €` });
    expect(element('apx-chart')).toMatchObject({ chart: { height: 220 }, plotOptions: { bar: { horizontal: true } } });

    const { labels } = element('apx-chart')?.['xaxis'] as { labels: { formatter: (value: string) => string } };

    expect(labels.formatter('5')).toBe('5 €');

    set({ categories: Array.from({ length: 10 }, String) });
    expect(element('apx-chart')).toMatchObject({ chart: { height: 400 } });

    set({ height: 180 });
    expect(element('apx-chart')).toMatchObject({ chart: { height: 180 } });
  });

  it('draws an empty chart if all values are zero', () => {
    set({ series: [{ name: 'Income', data: [0, null] }], horizontal: true });
    expect(element('fpc-empty-chart')).toMatchObject({ message: 'No data', height: 240 });

    set({ loading: true });
    expect(element('fpc-empty-state')).not.toBeNull();
  });
});
