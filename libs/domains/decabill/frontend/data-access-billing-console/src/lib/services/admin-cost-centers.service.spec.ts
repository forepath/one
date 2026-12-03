import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';

import { AdminCostCentersService } from './admin-cost-centers.service';

describe('AdminCostCentersService', () => {
  const base = 'http://api/admin/billing/cost-centers';
  let service: AdminCostCentersService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ENVIRONMENT, useValue: { billing: { urls: { restApi: 'http://api' } } } },
      ],
    });
    service = TestBed.inject(AdminCostCentersService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('sends the viewed tenant as query parameter on reads (empty values omitted)', () => {
    service.listBookings({ costCenterId: 'unassigned', search: ' ', limit: 25, offset: 0 }, 'all').subscribe();

    const req = http.expectOne((r) => r.url === `${base}/bookings`);

    expect(req.request.params.get('viewTenantId')).toBe('all');
    expect(req.request.params.get('costCenterId')).toBe('unassigned');
    expect(req.request.params.has('search')).toBe(false);
    req.flush({ items: [], total: 0, income: 0, expense: 0 });
  });

  it('sends the written tenant in the body; assignment targets never use the aggregate', () => {
    service.create({ number: '100', name: 'Sales' }, 'other').subscribe();

    const create = http.expectOne((r) => r.url === base && r.method === 'POST');

    expect(create.request.body).toEqual({ number: '100', name: 'Sales', viewTenantId: 'other' });
    create.flush({});

    service.listAssignmentTargets({ targetType: 'supplier' }, 'all').subscribe();

    const targets = http.expectOne((r) => r.url === `${base}/assignment-targets`);

    expect(targets.request.params.has('viewTenantId')).toBe(false);
    targets.flush({ items: [], total: 0 });
  });

  it('spools the CSV export without paging parameters (empty values omitted)', () => {
    service.exportBookings({ from: '2026-01-01', search: ' ', limit: 50, offset: 100 }, 'all').subscribe();

    const req = http.expectOne(`${base}/bookings/export/spool`);

    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ from: '2026-01-01', viewTenantId: 'all' });
  });

  it('uses the allocation and budget endpoints', () => {
    service.runAllocation('k1', '2026-03').subscribe();
    http.expectOne((r) => r.url === `${base}/allocation-keys/k1/run` && r.body.period === '2026-03').flush(null);
    service.saveBudget('c1', 2026, { incomeBudget: 1, expenseBudget: 2 }).subscribe();
    http.expectOne((r) => r.url === `${base}/c1/budgets/2026` && r.method === 'PUT').flush({});
  });
});
