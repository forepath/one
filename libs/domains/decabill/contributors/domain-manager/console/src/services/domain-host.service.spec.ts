import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_URL } from '@forepath/shared/frontend/util-contributor-ui';

import { DomainHostService } from './domain-host.service';

describe('DomainHostService', () => {
  let host: DomainHostService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_URL, useValue: 'http://api' },
        DomainHostService,
      ],
    });
    host = TestBed.inject(DomainHostService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('reads the profile and the registrar accounts of the customer', () => {
    host.getProfile().subscribe();
    http.expectOne('http://api/customer-profile').flush({});
    host.listAccountChoices('t1').subscribe();
    http.expectOne('http://api/customer-cloud-accounts/choices?serviceTypeId=t1').flush([]);
  });

  it('only offers DNS accounts that work', () => {
    const accounts = jest.fn();
    const account = { id: 'a1', isActive: true, status: 'valid' };

    host.listDnsAccounts().subscribe(accounts);
    http.expectOne('http://api/customer-dns-accounts?limit=200').flush({
      items: [account, { ...account, id: 'a2', isActive: false }, { ...account, id: 'a3', status: 'invalid' }],
    });
    expect(accounts).toHaveBeenCalledWith([account]);
  });
});
