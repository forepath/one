import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';

import { AdminInventoryService } from './admin-inventory.service';
import { AdminSpoolerService } from './admin-spooler.service';

describe('AdminInventoryService', () => {
  const articles = 'http://api/admin/billing/inventory/articles';
  let service: AdminInventoryService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ENVIRONMENT, useValue: { billing: { urls: { restApi: 'http://api' } } } },
        { provide: AdminSpoolerService, useValue: {} },
      ],
    });
    service = TestBed.inject(AdminInventoryService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('narrows the articles to one supplier together with the other filters', () => {
    service
      .listArticles({ supplierId: '7f8b6a52-3c1d-4e2f-9a0b-1c2d3e4f5a6b', activeOnly: true, limit: 10 })
      .subscribe();

    const req = http.expectOne((r) => r.url === articles);

    expect(req.request.params.get('supplierId')).toBe('7f8b6a52-3c1d-4e2f-9a0b-1c2d3e4f5a6b');
    expect(req.request.params.get('activeOnly')).toBe('true');
    expect(req.request.params.get('limit')).toBe('10');
    req.flush({ items: [], total: 0 });
  });

  it('omits the supplier filter when none is given', () => {
    service.listArticles({ search: 'router' }).subscribe();

    const req = http.expectOne((r) => r.url === articles);

    expect(req.request.params.has('supplierId')).toBe(false);
    expect(req.request.params.get('search')).toBe('router');
    req.flush({ items: [], total: 0 });
  });
});
