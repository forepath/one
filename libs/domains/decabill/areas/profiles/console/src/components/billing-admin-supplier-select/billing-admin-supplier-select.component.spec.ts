import { ComponentFixture, fakeAsync, TestBed, tick } from '@angular/core/testing';
import type { AdminSupplierProfileListItem } from '@decabill/profiles-api';
import { of, throwError } from 'rxjs';

import { AdminSupplierProfilesService } from '../../services/admin-supplier-profiles.service';

import { BillingAdminSupplierSelectComponent } from './billing-admin-supplier-select.component';

describe('BillingAdminSupplierSelectComponent', () => {
  const acme = { id: 's1', supplierNumber: 'SUP-1', company: 'Acme' } as AdminSupplierProfileListItem;
  const service = { list: jest.fn() };
  let fixture: ComponentFixture<BillingAdminSupplierSelectComponent>;
  let component: BillingAdminSupplierSelectComponent;

  beforeEach(() => {
    service.list.mockReset().mockReturnValue(of({ items: [acme], total: 1 }));
    TestBed.configureTestingModule({
      imports: [BillingAdminSupplierSelectComponent],
      providers: [{ provide: AdminSupplierProfilesService, useValue: service }],
    });
    fixture = TestBed.createComponent(BillingAdminSupplierSelectComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  function search(text: string): void {
    component.onSearchChange(text);
    fixture.detectChanges();
    tick(300);
    fixture.detectChanges();
  }

  it('searches once after typing and keeps what was picked', fakeAsync(() => {
    component.onSearchChange('ac');
    fixture.detectChanges();
    search(' acme ');

    expect(service.list.mock.calls).toEqual([[{ search: 'acme', limit: 20 }]]);
    expect(component.filteredSuppliers()).toEqual([acme]);
    expect(component.loading()).toBe(false);

    component.pickSupplier(acme, new Event('mousedown'));
    fixture.detectChanges();
    tick(300);

    expect(component.selectedSupplierId()).toBe('s1');
    expect(component.selectedSupplier()).toEqual(acme);
    expect(component.suggestionsOpen()).toBe(false);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Acme');

    component.clearSelection();
    expect(component.selectedSupplier()).toBeNull();
  }));

  it('shows nothing when the search fails', fakeAsync(() => {
    service.list.mockReturnValue(throwError(() => new Error('down')));
    search('x');

    expect(component.filteredSuppliers()).toEqual([]);
    expect(component.loading()).toBe(false);
  }));

  it('names a supplier by company, person, email or number', () => {
    const label = (fields: Partial<AdminSupplierProfileListItem>): string =>
      component.supplierPrimaryLabel({ id: 's', supplierNumber: 'SUP-9', ...fields } as AdminSupplierProfileListItem);

    expect([
      label({ company: ' Acme ' }),
      label({ firstName: 'Ada', lastName: 'L' }),
      label({ email: 'a@example.com' }),
      label({}),
    ]).toEqual(['Acme', 'Ada L', 'a@example.com', 'SUP-9']);
  });
});
