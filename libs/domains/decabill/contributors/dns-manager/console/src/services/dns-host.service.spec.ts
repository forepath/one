import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_URL } from '@forepath/shared/frontend/util-contributor-ui';

import { DnsHostService } from './dns-host.service';

describe('DnsHostService', () => {
  let host: DnsHostService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_URL, useValue: 'http://api' },
        DnsHostService,
      ],
    });
    host = TestBed.inject(DnsHostService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('asks for the accounts of the customer and their zones', () => {
    const accounts = jest.fn();

    host.listAccounts().subscribe(accounts);
    http.expectOne('http://api/customer-dns-accounts?limit=100').flush({ items: [{ id: 'a1' }], total: 1 });
    expect(accounts).toHaveBeenCalledWith([{ id: 'a1' }]);
    host.listAccountZones('a/1').subscribe();
    http.expectOne('http://api/customer-dns-accounts/a%2F1/zones').flush([]);
  });

  it('lists and checks the zones of the administration', () => {
    host.listZones().subscribe();
    http.expectOne('http://api/admin/billing/dns/zones').flush([]);
    host.verifyZone('z1').subscribe();
    expect(http.expectOne('http://api/admin/billing/dns/zones/z1/verify').request.method).toBe('POST');
  });
});
