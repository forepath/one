import { TestBed } from '@angular/core/testing';

import { MetricRangeSelectorComponent } from './metric-range-selector.component';

describe('MetricRangeSelectorComponent', () => {
  function render(inputs: Record<string, unknown>) {
    const fixture = TestBed.createComponent(MetricRangeSelectorComponent);
    const chosen: string[] = [];

    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);

    fixture.componentInstance.rangeChange.subscribe((range) => chosen.push(range));
    fixture.detectChanges();

    return { chosen, buttons: [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')] };
  }

  it('offers the ranges of metrics and marks the current one', () => {
    const { buttons } = render({ range: '24h' });

    expect(buttons.map((button) => button.textContent?.trim())).toEqual(['1 hour', '24 hours', '7 days', '30 days']);
    expect(buttons.map((button) => button.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false', 'false']);
  });

  it('reports another range, not the current one', () => {
    const { buttons, chosen } = render({ range: '30d', ranges: ['30d', '12m'] });

    buttons.forEach((button) => button.click());
    expect(chosen).toEqual(['12m']);
  });
});
