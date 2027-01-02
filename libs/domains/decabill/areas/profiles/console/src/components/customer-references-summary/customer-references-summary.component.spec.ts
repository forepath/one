import { TestBed } from '@angular/core/testing';

import { CustomerReferencesSummaryComponent } from './customer-references-summary.component';

describe('CustomerReferencesSummaryComponent', () => {
  function render(references: unknown, heading: string | null = null) {
    const fixture = TestBed.createComponent(CustomerReferencesSummaryComponent);

    fixture.componentRef.setInput('references', references);
    fixture.componentRef.setInput('heading', heading);
    fixture.detectChanges();

    return fixture;
  }

  it('renders nothing without references', () => {
    const fixture = render(null);

    expect(fixture.nativeElement.querySelector('[data-testid="customer-references-summary"]')).toBeNull();
  });

  it('lists the given references', () => {
    const fixture = render({
      orderReference: 'PO-4711',
      orderDate: null,
      contractReference: 'RV-1',
      projectReference: null,
      buyerReference: null,
    });
    const values = [...fixture.nativeElement.querySelectorAll('[data-testid="customer-references-value"]')].map(
      (element: HTMLElement) => element.textContent?.trim(),
    );

    expect(values).toEqual(['PO-4711', 'RV-1']);
  });

  it('uses the given heading (supplier invoices: our references)', () => {
    const fixture = render(
      { orderReference: 'B-1', orderDate: null, contractReference: null, projectReference: null, buyerReference: null },
      'Our references',
    );

    expect(fixture.nativeElement.textContent).toContain('Our references');
    expect(fixture.componentInstance.rows()[0].label).toBe('Order reference');
  });
});
