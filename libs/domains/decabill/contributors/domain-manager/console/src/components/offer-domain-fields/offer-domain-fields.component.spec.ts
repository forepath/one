import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { CONTACT, provideDomainManagerTesting } from '../../testing/domain-manager.testing';

import { OfferDomainFieldsComponent } from './offer-domain-fields.component';

describe('OfferDomainFieldsComponent', () => {
  it('registers a domain for a contact of the customer', () => {
    const configChange = jest.fn();
    const contacts = { list: jest.fn(() => of([CONTACT, { ...CONTACT, id: 'c2', userId: 'other' }])) };

    TestBed.configureTestingModule({
      imports: [OfferDomainFieldsComponent],
      providers: provideDomainManagerTesting({ contacts }),
    });

    const fixture = TestBed.createComponent(OfferDomainFieldsComponent);
    const fields = fixture.componentInstance;

    fixture.componentRef.setInput('config', { domain: 'old.com' });
    fixture.componentRef.setInput('customerUserId', 'u1');
    fixture.componentRef.setInput('configChange', configChange);
    fixture.detectChanges();

    expect(contacts.list).toHaveBeenCalledWith(true);
    expect(fields.contacts().map(({ id }) => id)).toEqual(['c1']);
    expect(fields.name()).toBe('old.com');

    fields.name.set(' New.com ');
    fields.setOwner('c1');
    expect(configChange).toHaveBeenLastCalledWith({
      domain: 'new.com',
      domainAction: 'register',
      domainOwnerContactId: 'c1',
    });
    fields.name.set('');
    fields.setOwner('');
    expect(configChange).toHaveBeenLastCalledWith({ domainAction: 'register' });
  });
});
