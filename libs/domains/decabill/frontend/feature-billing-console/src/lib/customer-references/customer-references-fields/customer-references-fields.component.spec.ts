import { TestBed } from '@angular/core/testing';
import { CustomerReferencesService } from '@forepath/decabill/frontend/data-access-billing-console';
import { of, throwError } from 'rxjs';

import { emptyCustomerReferencesForm } from '../customer-references.util';

import { CustomerReferencesFieldsComponent } from './customer-references-fields.component';

describe('CustomerReferencesFieldsComponent', () => {
  let service: { list: jest.Mock };

  function create(scope: unknown = null) {
    TestBed.configureTestingModule({
      imports: [CustomerReferencesFieldsComponent],
      providers: [{ provide: CustomerReferencesService, useValue: service }],
    });

    const fixture = TestBed.createComponent(CustomerReferencesFieldsComponent);

    fixture.componentRef.setInput('suggestionScope', scope);
    fixture.detectChanges();

    return fixture;
  }

  beforeEach(() => {
    service = {
      list: jest.fn().mockReturnValue(
        of({
          items: [
            { value: 'PO-1', issuedOn: '2026-11-01' },
            { value: 'PO-2', issuedOn: null },
          ],
          total: 2,
        }),
      ),
    };
  });

  it('loads no suggestions without a scope', () => {
    create();

    expect(service.list).not.toHaveBeenCalled();
  });

  it('offers recently used order references and applies one with its date', () => {
    const fixture = create({ kind: 'customer' });
    const component = fixture.componentInstance;

    expect(service.list).toHaveBeenCalledWith({ kind: 'customer' }, { kind: 'order', limit: 6 });
    expect(component.visibleSuggestions().map((entry) => entry.value)).toEqual(['PO-1', 'PO-2']);

    component.useSuggestion({ value: 'PO-1', issuedOn: '2026-11-01' });

    expect(component.value()).toEqual({
      ...emptyCustomerReferencesForm(),
      orderReference: 'PO-1',
      orderDate: '2026-11-01',
    });
    // The chosen reference is no longer offered.
    expect(component.visibleSuggestions().map((entry) => entry.value)).toEqual(['PO-2']);
  });

  it('flags a missing required order reference and works without suggestions on errors', () => {
    service.list.mockReturnValue(throwError(() => new Error('down')));

    const fixture = create({ kind: 'customer' });

    fixture.componentRef.setInput('requireOrderReference', true);
    fixture.detectChanges();

    expect(fixture.componentInstance.suggestions()).toEqual([]);
    expect(fixture.componentInstance.orderReferenceMissing()).toBe(true);

    fixture.componentInstance.update('orderReference', 'PO-9');

    expect(fixture.componentInstance.orderReferenceMissing()).toBe(false);
  });
});
