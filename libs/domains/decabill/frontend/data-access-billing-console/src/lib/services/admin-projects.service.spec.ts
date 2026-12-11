import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { fakeAsync, TestBed, tick } from '@angular/core/testing';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';

import { AdminProjectsService } from './admin-projects.service';

describe('AdminProjectsService', () => {
  let service: AdminProjectsService;
  let httpMock: HttpTestingController;
  const apiUrl = 'http://localhost:3200/api';

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [
        AdminProjectsService,
        {
          provide: ENVIRONMENT,
          useValue: {
            billing: {
              urls: {
                restApi: apiUrl,
              },
            },
          },
        },
      ],
    });
    service = TestBed.inject(AdminProjectsService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('gets unbilled effort bounds', (done) => {
    const bounds = {
      from: '2026-06-01T08:00:00.000Z',
      to: '2026-06-01T17:00:00.000Z',
      entryCount: 3,
      tripCount: 2,
    };

    service.getUnbilledEffortBounds('p-1').subscribe((res) => {
      expect(res).toEqual(bounds);
      done();
    });

    const req = httpMock.expectOne(`${apiUrl}/admin/billing/projects/p-1/unbilled-effort-bounds`);

    expect(req.request.method).toBe('GET');
    req.flush(bounds);
  });

  it('posts bill-effort with range and custom lines', (done) => {
    const dto = {
      from: '2026-06-01T08:00:00.000Z',
      to: '2026-06-01T17:00:00.000Z',
      subscriptionId: 'sub-1',
      lineItems: [{ description: 'Materials', quantity: 1, unitPriceNet: 25 }],
      includeTime: true,
      includeTravel: false,
    };
    const response = { invoiceId: 'inv-1', invoiceNumber: 'INV-1', billedMinutes: 60, amountNet: 125 };

    service.billEffort('p-1', dto).subscribe((res) => {
      expect(res).toEqual(response);
      done();
    });

    const req = httpMock.expectOne(`${apiUrl}/admin/billing/projects/p-1/bill-effort`);

    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(dto);
    req.flush(response);
  });

  it('lists the business trips of a project from the fleet logbook', (done) => {
    const page = { items: [], total: 0, limit: 25, offset: 0 };

    service.listTrips('p-1', { limit: 25, offset: 0 }).subscribe((res) => {
      expect(res).toEqual(page);
      done();
    });

    const req = httpMock.expectOne(
      (request) => request.url === `${apiUrl}/admin/billing/vehicle-trips` && request.params.get('projectId') === 'p-1',
    );

    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('limit')).toBe('25');
    req.flush(page);
  });

  it('spools the effort report and returns the finished PDF', fakeAsync(() => {
    const dto = {
      from: '2026-06-01T08:00:00.000Z',
      to: '2026-06-01T17:00:00.000Z',
      unbilledOnly: true,
    };
    const blob = new Blob(['pdf'], { type: 'application/pdf' });
    let res: Blob | undefined;

    service.generateEffortReport('p-1', dto).subscribe((value) => (res = value));

    const req = httpMock.expectOne(`${apiUrl}/admin/billing/projects/p-1/effort-report/spool`);

    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(dto);
    req.flush({ id: 'job-1', status: 'queued', hasFile: false });
    tick(0);
    httpMock
      .expectOne(`${apiUrl}/admin/billing/spooler/jobs/job-1`)
      .flush({ id: 'job-1', status: 'completed', hasFile: true });
    httpMock.expectOne(`${apiUrl}/admin/billing/spooler/jobs/job-1/file`).flush(blob);

    expect(res).toBe(blob);
  }));

  it('creates project with targetHours', (done) => {
    const dto = {
      userId: 'u-1',
      name: 'Alpha',
      hourlyRateNet: 100,
      targetHours: 40,
      currency: 'EUR',
    };
    const response = {
      id: 'p-1',
      ...dto,
      status: 'active',
      createdAt: '2024-01-01T00:00:00.000Z',
      updatedAt: '2024-01-01T00:00:00.000Z',
    };

    service.create(dto).subscribe((res) => {
      expect(res).toEqual(response);
      done();
    });

    const req = httpMock.expectOne(`${apiUrl}/admin/billing/projects`);

    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(dto);
    req.flush(response);
  });

  it('updates project with null targetHours to clear target', (done) => {
    const dto = { targetHours: null };
    const response = {
      id: 'p-1',
      userId: 'u-1',
      name: 'Alpha',
      status: 'active',
      hourlyRateNet: 100,
      targetHours: null,
      currency: 'EUR',
      createdAt: '2024-01-01T00:00:00.000Z',
      updatedAt: '2024-01-01T00:00:00.000Z',
    };

    service.update('p-1', dto).subscribe((res) => {
      expect(res).toEqual(response);
      done();
    });

    const req = httpMock.expectOne(`${apiUrl}/admin/billing/projects/p-1`);

    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(dto);
    req.flush(response);
  });

  it('gets the statistics over all projects with filters', (done) => {
    service
      .getStatistics({ from: '2026-01-01', to: '2026-12-31', groupBy: 'week', status: 'active', userId: 'u-1' })
      .subscribe((result) => {
        expect(result.currency).toBe('EUR');
        done();
      });

    const req = httpMock.expectOne((request) => request.url === `${apiUrl}/admin/billing/projects/statistics`);

    expect(req.request.params.get('from')).toBe('2026-01-01');
    expect(req.request.params.get('to')).toBe('2026-12-31');
    expect(req.request.params.get('groupBy')).toBe('week');
    expect(req.request.params.get('status')).toBe('active');
    expect(req.request.params.get('userId')).toBe('u-1');
    req.flush({ currency: 'EUR' });
  });

  it('gets the statistics of one project', (done) => {
    service.getProjectStatistics('p-1', { groupBy: 'month' }).subscribe((result) => {
      expect(result.projectId).toBe('p-1');
      done();
    });

    const req = httpMock.expectOne((request) => request.url === `${apiUrl}/admin/billing/projects/p-1/statistics`);

    expect(req.request.params.get('groupBy')).toBe('month');
    expect(req.request.params.has('from')).toBe(false);
    req.flush({ projectId: 'p-1' });
  });
});
