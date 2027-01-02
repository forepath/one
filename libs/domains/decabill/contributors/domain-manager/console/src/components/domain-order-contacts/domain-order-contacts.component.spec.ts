import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { CONTACT, findByTestId } from '../../testing/domain-manager.testing';
import type { DomainOrderForm } from '../../types/domain-order.types';
import { createDomainOrder } from '../../utils/domain-order.utils';

import { DomainOrderContactsComponent } from './domain-order-contacts.component';

describe('DomainOrderContactsComponent', () => {
  const changed = jest.fn();

  function create(form: Partial<DomainOrderForm> = {}, inputs: Record<string, unknown> = {}) {
    const fixture = TestBed.createComponent(DomainOrderContactsComponent);

    fixture.componentInstance.changed.subscribe(changed);
    Object.entries({ form: { ...createDomainOrder(), ...form }, ...inputs }).forEach(([name, value]) =>
      fixture.componentRef.setInput(name, value),
    );
    fixture.detectChanges();

    return fixture;
  }

  beforeEach(() => {
    changed.mockReset();
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
  });

  it('asks for a new contact or for the details the owner lacks', () => {
    const fixture = create(
      { owner: 'c1' },
      { contacts: [CONTACT], missingFields: [{ key: 'vat', label: 'VAT id', required: true }] },
    );
    const requested = jest.fn();

    fixture.componentInstance.contactRequested.subscribe(requested);
    findByTestId(fixture, 'domain-order-new-contact')?.querySelector('button')?.click();
    findByTestId(fixture, 'domain-order-contact-incomplete')?.querySelector('button')?.click();
    expect(requested.mock.calls).toEqual([[{ role: 'owner', contact: null }], [{ role: 'owner', contact: CONTACT }]]);
  });

  it('forgets the other contacts when they are switched off', () => {
    const fields = create({ tech: 'c1' }, { otherContacts: true }).componentInstance;

    fields.setRole('billing', 'c1');
    expect(changed).toHaveBeenLastCalledWith({ billing: 'c1' });
    fields.toggleOtherContacts(false);
    expect(changed).toHaveBeenLastCalledWith({ admin: '', tech: '', billing: '' });
    expect(fields.otherContacts()).toBe(false);
  });
});
