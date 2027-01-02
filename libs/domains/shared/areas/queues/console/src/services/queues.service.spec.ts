import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { QUEUES_ENVIRONMENT } from '../constants/queues.tokens';

import { QueuesService } from './queues.service';

describe('QueuesService', () => {
  let http: HttpTestingController;
  let service: QueuesService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        QueuesService,
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: QUEUES_ENVIRONMENT, useValue: { apiUrl: '/api', basePath: 'admin/queues' } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    service = TestBed.inject(QueuesService);
  });

  afterEach(() => http.verify());

  it('reads the overview, the schedules and a job', () => {
    service.getOverview().subscribe();
    service.listSchedules().subscribe();
    service.getJob('billing', 'a/b').subscribe();

    for (const url of ['/api/admin/queues', '/api/admin/queues/schedules', '/api/admin/queues/billing/jobs/a%2Fb']) {
      expect(http.expectOne(url).request.method).toBe('GET');
    }
  });

  it('only sends the filters that are set', () => {
    service.listJobs({ queue: 'billing', state: null, name: '', limit: 50, offset: 0 }).subscribe();
    service.listJobs({ queue: 'billing', state: 'failed', name: 'dun', limit: 50, offset: 50 }).subscribe();

    http.expectOne('/api/admin/queues/billing/jobs?limit=50&offset=0');
    http.expectOne('/api/admin/queues/billing/jobs?limit=50&offset=50&state=failed&name=dun');
  });

  it('retries a job and runs a schedule', () => {
    service.retryJob('billing', 'dunning.1').subscribe();
    service.runSchedule('dunning').subscribe();

    expect(http.expectOne('/api/admin/queues/billing/jobs/dunning.1/retry').request.method).toBe('POST');
    expect(http.expectOne('/api/admin/queues/schedules/dunning/run').request.method).toBe('POST');
  });
});
