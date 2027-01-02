import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';

import { SpoolJobsService } from './spool-jobs.service';

describe('SpoolJobsService', () => {
  const url = 'http://localhost/api/admin/billing/spooler/jobs';
  let service: SpoolJobsService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ENVIRONMENT, useValue: { billing: { urls: { restApi: 'http://localhost/api' } } } },
      ],
    });
    service = TestBed.inject(SpoolJobsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('lists jobs with the filters that are set', () => {
    service.list({ status: 'failed', kind: undefined, limit: 10, offset: 0 }).subscribe();

    expect(http.expectOne((request) => request.url === url).request.params.toString()).toBe(
      'status=failed&limit=10&offset=0',
    );
  });

  it('downloads, retries and cancels', () => {
    service.downloadFile('job-1').subscribe();
    service.retry('job-1').subscribe();
    service.cancel('job-1').subscribe();

    expect(http.expectOne(`${url}/job-1/file`).request.responseType).toBe('blob');
    expect(http.expectOne(`${url}/job-1/retry`).request.method).toBe('POST');
    expect(http.expectOne(`${url}/job-1/cancel`).request.method).toBe('POST');
  });
});
