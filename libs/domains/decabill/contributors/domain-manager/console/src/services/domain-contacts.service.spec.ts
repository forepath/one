import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_URL } from '@forepath/shared/frontend/util-contributor-ui';
import { of, throwError } from 'rxjs';

import { CAPABILITIES, DOMAIN } from '../testing/domain-manager.testing';
import type { DomainContactInput } from '../types/domain-manager.types';

import { DomainContactsService } from './domain-contacts.service';
import { RegisteredDomainsService } from './registered-domains.service';

describe('DomainContactsService', () => {
  const base = 'http://api/contributor/addon/domain-manager/contacts';
  const domains = { list: jest.fn(), update: jest.fn() };
  let contacts: DomainContactsService;
  let http: HttpTestingController;

  beforeEach(() => {
    jest.resetAllMocks();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_URL, useValue: 'http://api' },
        DomainContactsService,
        { provide: RegisteredDomainsService, useValue: domains },
      ],
    });
    contacts = TestBed.inject(DomainContactsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('reads those of the customer or of all customers', () => {
    contacts.list().subscribe();
    http.expectOne(base).flush([]);
    contacts.list(true).subscribe();
    http.expectOne('http://api/admin/billing/contributor/addon/domain-manager/contacts').flush([]);
  });

  it('creates, changes and deletes', () => {
    const input = { firstName: 'Ada' } as DomainContactInput;

    contacts.save(null, input).subscribe();
    expect(http.expectOne(base).request.method).toBe('POST');
    contacts.save('a/b', input).subscribe();
    expect(http.expectOne(`${base}/a%2Fb`).request.method).toBe('PUT');
    contacts.delete('c1').subscribe();
    expect(http.expectOne(`${base}/c1`).request.method).toBe('DELETE');
  });

  it('sends a contact to every registrar that takes it and names the ones that refuse', () => {
    const failed = jest.fn();

    domains.list.mockReturnValue(
      of({
        items: [
          DOMAIN,
          { ...DOMAIN, id: 'd2', displayName: 'b.example', contacts: { ...DOMAIN.contacts, owner: null, tech: 'c1' } },
          { ...DOMAIN, id: 'd3', capabilities: { ...CAPABILITIES, contacts: false } },
          { ...DOMAIN, id: 'd4', contacts: { ...DOMAIN.contacts, owner: 'other' } },
        ],
      }),
    );
    domains.update.mockReturnValueOnce(of(DOMAIN)).mockReturnValueOnce(throwError(() => new Error('No')));
    contacts.sendToRegistrars('c1').subscribe(failed);

    expect(domains.update.mock.calls.map(([id]) => id)).toEqual(['d1', 'd2']);
    expect(domains.update).toHaveBeenLastCalledWith(
      'd2',
      {
        kind: 'setContacts',
        roles: { ownerContactId: 'c1', adminContactId: null, techContactId: 'c1', billingContactId: null },
      },
      false,
    );
    expect(failed).toHaveBeenCalledWith(['b.example']);
  });
});
