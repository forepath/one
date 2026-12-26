import { TestBed } from '@angular/core/testing';
import { ServicePlansService } from '@forepath/decabill/frontend/data-access-billing-console';
import { of, throwError } from 'rxjs';

import { PlanPricesDialogComponent } from './plan-prices-dialog.component';

jest.mock('../../billing-country-options', () => ({ getCountryDisplayName: (code: string) => code }));

describe('PlanPricesDialogComponent', () => {
  const service = { listPlanPriceVariants: jest.fn(), previewPlanPriceChanges: jest.fn() };
  const variant = {
    providerId: 'aws',
    region: 'eu-central-1',
    serverType: 't3.small',
    basePrice: 20,
    periodPrice: 25,
    providerPrice: 22,
    providerCurrency: 'USD',
    isAvailable: true,
    isOrderable: true,
    runDate: '2026-12-24',
  };

  beforeEach(() => {
    service.listPlanPriceVariants.mockReset().mockReturnValue(of([variant]));
    service.previewPlanPriceChanges.mockReset().mockReturnValue(of([]));
    TestBed.configureTestingModule({
      imports: [PlanPricesDialogComponent],
      providers: [{ provide: ServicePlansService, useValue: service }],
    });
  });

  function open(plan: unknown) {
    const fixture = TestBed.createComponent(PlanPricesDialogComponent);

    fixture.componentRef.setInput('plan', plan);
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();

    return fixture;
  }

  it('loads nothing while closed', () => {
    TestBed.createComponent(PlanPricesDialogComponent).detectChanges();

    expect(service.previewPlanPriceChanges).not.toHaveBeenCalled();
  });

  it('shows the stored prices of a plan and says when recalculation is off', () => {
    const fixture = open({ id: 'p1', name: 'Server', autoRecalculatePriceDaily: false });
    const text = document.body.textContent ?? '';

    expect(service.listPlanPriceVariants).toHaveBeenCalledWith('p1');
    expect(service.previewPlanPriceChanges).toHaveBeenCalledWith('p1');
    expect(text).toContain('t3.small');
    expect(text).toContain('Daily price recalculation is off');
    fixture.destroy();
  });

  it('reviews every recalculated plan without a plan', () => {
    const fixture = open(null);

    expect(service.listPlanPriceVariants).not.toHaveBeenCalled();
    expect(service.previewPlanPriceChanges).toHaveBeenCalledWith(undefined);
    expect(document.body.textContent).toContain('No plan uses daily recalculation.');
    fixture.destroy();
  });

  it('reports a failed preview without hiding the stored prices', () => {
    service.previewPlanPriceChanges.mockReturnValue(throwError(() => new Error('boom')));
    const fixture = open({ id: 'p1', name: 'Server', autoRecalculatePriceDaily: true });

    expect(fixture.componentInstance.changesError()).toBeTruthy();
    expect(fixture.componentInstance.priceRows()).toHaveLength(1);
    fixture.destroy();
  });
});
