import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';

import { AdminEmployeeProfilesService } from './admin-employee-profiles.service';

describe('AdminEmployeeProfilesService', () => {
  let service: AdminEmployeeProfilesService;
  let httpMock: HttpTestingController;
  const apiUrl = 'http://localhost:3200/api';

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [
        AdminEmployeeProfilesService,
        { provide: ENVIRONMENT, useValue: { billing: { urls: { restApi: apiUrl } } } },
      ],
    });
    service = TestBed.inject(AdminEmployeeProfilesService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('loads overview, trust score and time entries of an employee', () => {
    service.getOverview('e1').subscribe();
    httpMock.expectOne(`${apiUrl}/admin/billing/employee-profiles/e1/overview`).flush({});

    service.getTrustScore('e1').subscribe();
    httpMock.expectOne(`${apiUrl}/admin/billing/employee-profiles/e1/trust-score`).flush({});

    service.recomputeTrustScore('e1').subscribe();
    const recompute = httpMock.expectOne(`${apiUrl}/admin/billing/employee-profiles/e1/trust-score/recompute`);

    expect(recompute.request.method).toBe('POST');
    recompute.flush({});

    service.listTimeEntries('e1', { limit: 25, offset: 50, from: '2026-01-01' }).subscribe();
    const req = httpMock.expectOne((r) => r.url === `${apiUrl}/admin/billing/employee-profiles/e1/time-entries`);

    expect(req.request.params.get('limit')).toBe('25');
    expect(req.request.params.get('offset')).toBe('50');
    expect(req.request.params.get('from')).toBe('2026-01-01');
    req.flush({ items: [], total: 0, limit: 25, offset: 50 });
  });
});
