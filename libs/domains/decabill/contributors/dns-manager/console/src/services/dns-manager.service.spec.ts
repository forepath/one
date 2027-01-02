import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_URL } from '@forepath/shared/frontend/util-contributor-ui';

import { DnsManagerService } from './dns-manager.service';

describe('DnsManagerService', () => {
  let manager: DnsManagerService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_URL, useValue: 'http://api' },
        DnsManagerService,
      ],
    });
    manager = TestBed.inject(DnsManagerService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('switches between customer and admin paths', () => {
    manager.overview('s1', 'i1').subscribe();
    http.expectOne('http://api/subscriptions/s1/items/i1/dns-manager').flush({});

    manager.listRecords('s1', 'i1', 'g1', true).subscribe();
    http.expectOne('http://api/admin/billing/subscriptions/s1/items/i1/dns-manager/grants/g1/records').flush([]);
  });

  it('encodes record ids', () => {
    manager.deleteRecord('s1', 'i1', 'g1', 'a/b').subscribe();
    http.expectOne('http://api/subscriptions/s1/items/i1/dns-manager/grants/g1/records/a%2Fb').flush(null);
  });
});
