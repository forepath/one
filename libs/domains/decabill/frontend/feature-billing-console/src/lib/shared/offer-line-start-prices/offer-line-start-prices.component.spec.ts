import { TestBed } from '@angular/core/testing';

import { OfferLineStartPricesComponent } from './offer-line-start-prices.component';

describe('OfferLineStartPricesComponent', () => {
  const text = (pricingSnapshot: Record<string, unknown> | null) => {
    const fixture = TestBed.createComponent(OfferLineStartPricesComponent);

    fixture.componentRef.setInput('line', { pricingSnapshot });
    fixture.componentRef.setInput('currency', 'EUR');
    fixture.detectChanges();

    return (fixture.nativeElement as HTMLElement).textContent?.replace(/\s+/g, ' ').trim();
  };

  it('names the setup fee and the first price, also a free first period', () => {
    expect(text({ setupNet: 5, firstPeriodPriceNet: 0 })).toMatch(/Setup fee.*5\.00.*First price.*0\.00/);
  });

  it('shows nothing for lines without them', () => {
    expect(text({ setupNet: 0, firstPeriodPriceNet: null })).toBe('');
    expect(text(null)).toBe('');
  });
});
