import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';

import { AdminCatalogPricesService } from './admin-catalog-prices.service';

describe('AdminCatalogPricesService', () => {
  const base = 'http://api/admin/billing/catalog-prices/preview';
  let service: AdminCatalogPricesService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ENVIRONMENT, useValue: { billing: { urls: { restApi: 'http://api' } } } },
      ],
    });
    service = TestBed.inject(AdminCatalogPricesService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('requests the preview with target, amount and unique upper-case currencies', () => {
    service
      .preview({ targetType: 'meter', eurAmount: 1.5, targetId: 'm-1', currencies: ['usd', 'GBP', 'USD', ' '] })
      .subscribe();

    const req = http.expectOne((r) => r.url === base);

    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('targetType')).toBe('meter');
    expect(req.request.params.get('eurAmount')).toBe('1.5');
    expect(req.request.params.get('targetId')).toBe('m-1');
    expect(req.request.params.get('currencies')).toBe('USD,GBP');
    req.flush({ eurAmount: 1.5, items: [] });
  });

  it('omits target id and currencies when not given', () => {
    service.preview({ targetType: 'service_plan', eurAmount: 10 }).subscribe();

    const req = http.expectOne((r) => r.url === base);

    expect(req.request.params.has('targetId')).toBe(false);
    expect(req.request.params.has('currencies')).toBe(false);
    req.flush({ eurAmount: 10, items: [] });
  });
});
