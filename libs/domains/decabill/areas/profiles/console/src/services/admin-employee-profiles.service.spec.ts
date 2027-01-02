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

  it('loads overview and trust score of an employee', () => {
    service.getOverview('e1').subscribe();
    httpMock.expectOne(`${apiUrl}/admin/billing/employee-profiles/e1/overview`).flush({});

    service.getTrustScore('e1').subscribe();
    httpMock.expectOne(`${apiUrl}/admin/billing/employee-profiles/e1/trust-score`).flush({});

    service.recomputeTrustScore('e1').subscribe();
    const recompute = httpMock.expectOne(`${apiUrl}/admin/billing/employee-profiles/e1/trust-score/recompute`);

    expect(recompute.request.method).toBe('POST');
    recompute.flush({});
  });
});
