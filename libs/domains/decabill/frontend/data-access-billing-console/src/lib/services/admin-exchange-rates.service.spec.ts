import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';

import { AdminExchangeRatesService } from './admin-exchange-rates.service';

describe('AdminExchangeRatesService', () => {
  const base = 'http://api/admin/billing/exchange-rates';
  let service: AdminExchangeRatesService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ENVIRONMENT, useValue: { billing: { urls: { restApi: 'http://api' } } } },
      ],
    });
    service = TestBed.inject(AdminExchangeRatesService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('loads the overview', () => {
    service.overview().subscribe();

    const req = http.expectOne(`${base}/overview`);

    expect(req.request.method).toBe('GET');
    req.flush({ functionalCurrency: 'EUR', currencies: [], missingCurrencies: [], latestEcbRateDate: null });
  });

  it('lists rates with filters and paging (empty values omitted)', () => {
    service.list({ currency: 'USD', from: ' ', limit: 25, offset: 50 }).subscribe();

    const req = http.expectOne((r) => r.url === base);

    expect(req.request.params.get('currency')).toBe('USD');
    expect(req.request.params.get('limit')).toBe('25');
    expect(req.request.params.get('offset')).toBe('50');
    expect(req.request.params.has('from')).toBe(false);
    req.flush({ items: [], total: 0 });
  });

  it('sends the search and the name-matched codes comma separated', () => {
    service.list({ search: 'dollar', searchCodes: ['USD', 'AUD'] }).subscribe();

    const req = http.expectOne((r) => r.url === base);

    expect(req.request.params.get('search')).toBe('dollar');
    expect(req.request.params.get('searchCodes')).toBe('USD,AUD');
    req.flush({ items: [], total: 0 });

    service.list({ search: 'usd', searchCodes: [] }).subscribe();

    const plain = http.expectOne((r) => r.url === base);

    expect(plain.request.params.has('searchCodes')).toBe(false);
    plain.flush({ items: [], total: 0 });
  });

  it('posts a manual rate and the ECB fetch', () => {
    service.setRate({ currency: 'USD', rateDate: '2026-12-01', rate: 1.05 }).subscribe();

    const set = http.expectOne((r) => r.url === base && r.method === 'POST');

    expect(set.request.body).toEqual({ currency: 'USD', rateDate: '2026-12-01', rate: 1.05 });
    set.flush({});

    service.fetchEcb().subscribe();

    const fetch = http.expectOne(`${base}/fetch`);

    expect(fetch.request.method).toBe('POST');
    fetch.flush({ stored: 30 });
  });
});
