import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_URL } from '@forepath/shared/frontend/util-contributor-ui';

import { DnsDomainsService } from './dns-domains.service';

describe('DnsDomainsService', () => {
  const base = 'http://api/contributor/addon/dns-manager/zones';
  const adminBase = 'http://api/admin/billing/contributor/addon/dns-manager/zones';
  let domains: DnsDomainsService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_URL, useValue: 'http://api' },
        DnsDomainsService,
      ],
    });
    domains = TestBed.inject(DnsDomainsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('switches between customer and admin paths', () => {
    domains.get('z1').subscribe();
    http.expectOne(`${base}/z1`).flush({});
    domains.getAsAdmin('z1').subscribe();
    http.expectOne(`${adminBase}/z1`).flush({});
    domains.listRecords('z1', false).subscribe();
    http.expectOne(`${base}/z1/records`).flush([]);
    domains.listRecords('z1', true).subscribe();
    http.expectOne(`${adminBase}/z1/records`).flush([]);
  });

  it('deletes domains only as the customer', () => {
    domains.delete('z/1').subscribe();
    expect(http.expectOne(`${base}/z%2F1`).request.method).toBe('DELETE');
  });
});
