import { NO_ERRORS_SCHEMA } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { FpcEmptyChartComponent } from './empty-chart.component';

describe('FpcEmptyChartComponent', () => {
  function render(kind: 'series' | 'donut') {
    TestBed.overrideComponent(FpcEmptyChartComponent, { set: { imports: [], schemas: [NO_ERRORS_SCHEMA] } });
    const fixture = TestBed.createComponent(FpcEmptyChartComponent);

    fixture.componentRef.setInput('kind', kind);
    fixture.componentRef.setInput('message', 'No data yet.');
    fixture.detectChanges();

    return fixture;
  }

  it.each(['series', 'donut'] as const)('draws an empty %s chart and keeps the message for screen readers', (kind) => {
    const element = render(kind).nativeElement as HTMLElement;

    expect(element.querySelectorAll('apx-chart')).toHaveLength(1);
    expect(element.querySelector('.visually-hidden')?.textContent).toBe('No data yet.');
    expect(element.querySelector('[aria-hidden="true"] apx-chart')).not.toBeNull();
  });

  it('labels only the zero line', () => {
    const labels = render('series').componentInstance.yaxis.labels as { formatter: (value: number) => string };

    expect([0, 1, 4].map(labels.formatter)).toEqual(['0', '', '']);
  });
});
