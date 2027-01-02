import { NO_ERRORS_SCHEMA } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { DocumentTermsSummaryDirective } from '../../documents/directives/document-terms-summary.directive';

import { PlanOrderTermsComponent } from './plan-order-terms.component';

jest.mock('../../billing-country-options', () => ({ getCountryDisplayName: (code: string) => code }));

describe('PlanOrderTermsComponent', () => {
  // The terms themselves are a part of the documents area.
  beforeEach(() => {
    TestBed.overrideComponent(PlanOrderTermsComponent, {
      remove: { imports: [DocumentTermsSummaryDirective] },
      add: { schemas: [NO_ERRORS_SCHEMA] },
    });
  });

  function create(plan: object): string {
    const fixture = TestBed.createComponent(PlanOrderTermsComponent);

    fixture.componentRef.setInput('plan', plan);
    fixture.detectChanges();

    return (fixture.nativeElement as HTMLElement).textContent ?? '';
  }

  it('shows nothing that the plan does not have', () => {
    expect(create({}).trim()).toBe('');
  });

  it('names price changes, terms and the right to withdraw', () => {
    const text = create({
      autoRecalculatePriceDaily: true,
      withdrawalPolicy: { periodDays: 14, allowedAfterProvisioning: true },
      effectiveDocumentTerms: { paymentDueDays: 30 },
    });

    expect(text).toContain('Automatic price adjustment');
    expect(text).toContain('Payment and delivery terms');
    expect(text).toContain('14');
    expect(text).toContain('even after the service is provisioned');
  });
});
