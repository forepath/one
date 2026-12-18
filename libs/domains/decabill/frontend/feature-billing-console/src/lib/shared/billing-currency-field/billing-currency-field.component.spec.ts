import { TestBed } from '@angular/core/testing';

import { BillingCurrencyFieldComponent } from './billing-currency-field.component';

describe('BillingCurrencyFieldComponent', () => {
  function render(inputs: { changeable: boolean; blockers?: Array<{ reason: string; count: number }> }) {
    const fixture = TestBed.createComponent(BillingCurrencyFieldComponent);

    fixture.componentRef.setInput('currency', 'EUR');
    fixture.componentRef.setInput('changeable', inputs.changeable);
    fixture.componentRef.setInput('blockers', inputs.blockers ?? []);
    fixture.detectChanges();

    return fixture;
  }

  it('offers the currency when nothing is open', () => {
    const element = render({ changeable: true }).nativeElement as HTMLElement;

    expect(element.querySelector('[data-testid="billing-currency-blocked"]')).toBeNull();
  });

  it('lists what is still open when the currency cannot change', () => {
    const fixture = render({
      changeable: false,
      blockers: [
        { reason: 'subscriptions', count: 2 },
        { reason: 'invoices', count: 1 },
      ],
    });
    const items = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll(
        '[data-testid="billing-currency-blocked"] fpc-key-value-list [data-key]',
      ),
    );

    expect(items.map((item) => item.getAttribute('data-key'))).toEqual(['subscriptions', 'invoices']);
    expect(items[0].textContent).toContain('2');
    expect(fixture.componentInstance.blockerItems()[0].label).toBe('Subscriptions that have not ended');
  });
});
