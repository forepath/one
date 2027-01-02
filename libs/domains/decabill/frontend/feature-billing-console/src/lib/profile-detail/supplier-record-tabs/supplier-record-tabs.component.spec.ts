import { TestBed } from '@angular/core/testing';
import { SupplierContractsService } from '@forepath/decabill/frontend/data-access-billing-console';
import { of } from 'rxjs';

import { SupplierRecordTabsComponent } from './supplier-record-tabs.component';

jest.mock('../../billing-country-options', () => ({ getCountryDisplayName: (code: string) => code }));

describe('SupplierRecordTabsComponent', () => {
  it('lists the contracts of the supplier on one page', () => {
    const list = jest.fn(() => of([{ id: 'c1', contractNumber: 'K-1' }]));

    TestBed.configureTestingModule({
      providers: [{ provide: SupplierContractsService, useValue: { list } }],
    }).overrideComponent(SupplierRecordTabsComponent, { set: { imports: [], template: '' } });

    const fixture = TestBed.createComponent(SupplierRecordTabsComponent);
    const found: unknown[] = [];

    fixture.componentRef.setInput('tab', 'contracts');
    fixture.componentRef.setInput('recordId', 'p1');
    fixture.componentInstance.loadContracts({ limit: 25, offset: 0 }).subscribe((page) => found.push(page));
    fixture.componentInstance.loadContracts({ limit: 25, offset: 25 }).subscribe((page) => found.push(page));

    expect(found).toEqual([
      { items: [{ id: 'c1', contractNumber: 'K-1' }], total: 1 },
      { items: [], total: 0 },
    ]);
    expect(list).toHaveBeenCalledTimes(1);
  });
});
