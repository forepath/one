import { TestBed } from '@angular/core/testing';
import {
  AdminBillingService,
  AdminSupplierInvoicesService,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { of, throwError } from 'rxjs';

import { TurnoverChartComponent } from './turnover-chart.component';

describe('TurnoverChartComponent', () => {
  const summary = { currency: 'EUR', series: [{ period: '2026-12', totalGross: 119 }] };
  const getStatisticsSummary = jest.fn();
  const getSummary = jest.fn();

  function open(partner: 'customer' | 'supplier', partnerId: string): TurnoverChartComponent {
    TestBed.configureTestingModule({
      providers: [
        { provide: AdminBillingService, useValue: { getStatisticsSummary } },
        { provide: AdminSupplierInvoicesService, useValue: { getSummary } },
      ],
    }).overrideComponent(TurnoverChartComponent, { set: { imports: [], template: '' } });

    const fixture = TestBed.createComponent(TurnoverChartComponent);

    fixture.componentRef.setInput('partner', partner);
    fixture.componentRef.setInput('partnerId', partnerId);
    fixture.detectChanges();

    return fixture.componentInstance;
  }

  beforeEach(() => {
    jest.resetAllMocks();
    getStatisticsSummary.mockReturnValue(of(summary));
    getSummary.mockReturnValue(of(summary));
  });

  it('shows the revenue with a customer by month', () => {
    const view = open('customer', 'u1');

    expect(getStatisticsSummary).toHaveBeenCalledWith(expect.objectContaining({ userId: 'u1', groupBy: 'month' }));
    expect(view.chart()?.series).toEqual([{ name: 'Revenue (last 12 months)', data: [119] }]);
    expect(view.loading()).toBe(false);
  });

  it('shows the spend at a supplier', () => {
    const view = open('supplier', 's1');

    expect(getSummary).toHaveBeenCalledWith(expect.objectContaining({ supplierId: 's1' }));
    expect(view.chart()?.colors).toEqual(['var(--bs-danger)']);
  });

  it('stays empty without figures', () => {
    getSummary.mockReturnValue(throwError(() => new Error('down')));

    expect(open('supplier', 's1').chart()).toBeNull();
  });
});
