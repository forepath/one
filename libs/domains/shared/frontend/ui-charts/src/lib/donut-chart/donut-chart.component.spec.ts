import { NO_ERRORS_SCHEMA } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { FpcDonutChartComponent } from './donut-chart.component';

describe('FpcDonutChartComponent', () => {
  let fixture: ComponentFixture<FpcDonutChartComponent>;
  const element = (selector: string): Record<string, unknown> | null => fixture.nativeElement.querySelector(selector);
  const set = (inputs: Record<string, unknown>): void => {
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);

    fixture.detectChanges();
  };

  beforeEach(() => {
    TestBed.overrideComponent(FpcDonutChartComponent, { set: { imports: [], schemas: [NO_ERRORS_SCHEMA] } });
    fixture = TestBed.createComponent(FpcDonutChartComponent);
    set({
      slices: [
        { label: 'Open', value: 3 },
        { label: 'Paid', value: 1, tooltip: '1 of 4' },
      ],
      valueFormat: (value: number) => `${value} €`,
      emptyText: 'No data',
    });
  });

  it('draws the shares with percentages', () => {
    const chart = element('apx-chart');

    expect(chart).toMatchObject({ series: [3, 1], labels: ['Open', 'Paid'], chart: { type: 'donut' } });

    const { formatter } = chart?.['dataLabels'] as { formatter: (percent: number) => string };

    expect(formatter(33.333)).toBe('33.3%');
  });

  it('shows the value or an own text in the tooltip', () => {
    const { y } = element('apx-chart')?.['tooltip'] as {
      y: { formatter: (value: number, options: { seriesIndex: number }) => string };
    };

    expect(y.formatter(3, { seriesIndex: 0 })).toBe('3 €');
    expect(y.formatter(1, { seriesIndex: 1 })).toBe('1 of 4');
  });

  it('draws an empty ring without values', () => {
    set({ slices: [{ label: 'Open', value: 0 }] });
    expect(element('fpc-empty-chart')).toMatchObject({ message: 'No data' });

    set({ loading: true });
    expect(element('fpc-empty-state')).not.toBeNull();
  });
});
