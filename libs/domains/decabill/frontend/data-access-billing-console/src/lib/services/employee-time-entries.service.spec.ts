import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';

import { EmployeeTimeEntriesService } from './employee-time-entries.service';

describe('EmployeeTimeEntriesService', () => {
  const apiUrl = 'http://localhost:3200/api';
  let service: EmployeeTimeEntriesService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ENVIRONMENT, useValue: { billing: { urls: { restApi: apiUrl } } } },
      ],
    });
    service = TestBed.inject(EmployeeTimeEntriesService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('lists the time entries of an employee', () => {
    service.list('e1', { limit: 25, offset: 50, from: '2026-01-01' }).subscribe();

    const { request } = http.expectOne(
      ({ url }) => url === `${apiUrl}/admin/billing/employee-profiles/e1/time-entries`,
    );

    expect(request.params.toString()).toBe('limit=25&offset=50&from=2026-01-01');
  });
});
