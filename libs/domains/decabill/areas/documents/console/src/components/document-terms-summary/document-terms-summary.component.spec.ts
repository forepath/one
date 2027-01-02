import { TestBed } from '@angular/core/testing';

import { DocumentTermsSummaryComponent } from './document-terms-summary.component';

describe('DocumentTermsSummaryComponent', () => {
  function create(terms: unknown, layout: 'card' | 'inline' = 'card'): HTMLElement {
    const fixture = TestBed.createComponent(DocumentTermsSummaryComponent);

    fixture.componentRef.setInput('terms', terms);
    fixture.componentRef.setInput('layout', layout);
    fixture.detectChanges();

    return fixture.nativeElement as HTMLElement;
  }

  it('shows nothing without terms', () => {
    expect(create(null).textContent?.trim()).toBe('');
  });

  it('shows payment and delivery terms', () => {
    const card = create({ paymentDueDays: 14, deliveryTermsCode: 'CUSTOM', deliveryTermsText: 'Online access' });

    expect(card.querySelector('fpc-item-card')).not.toBeNull();
    expect(card.textContent).toContain('14');
    expect(card.textContent).toContain('Online access');
  });

  it('can be part of another card', () => {
    const inline = create({ paymentDueDays: 14 }, 'inline');

    expect(inline.querySelector('fpc-item-card')).toBeNull();
    expect(inline.textContent).not.toContain('Delivery terms');
  });
});
