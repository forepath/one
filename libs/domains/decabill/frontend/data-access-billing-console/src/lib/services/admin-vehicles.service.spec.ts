import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import { of } from 'rxjs';

import { AdminSpoolerService } from './admin-spooler.service';
import { AdminVehiclesService } from './admin-vehicles.service';

describe('AdminVehiclesService', () => {
  const base = 'http://api/admin/billing/vehicles';
  const trips = 'http://api/admin/billing/vehicle-trips';
  let service: AdminVehiclesService;
  let http: HttpTestingController;
  const spoolAndDownload = jest.fn((request$) => {
    request$.subscribe();

    return of(new Blob(['x']));
  });

  beforeEach(() => {
    spoolAndDownload.mockClear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ENVIRONMENT, useValue: { billing: { urls: { restApi: 'http://api' } } } },
        { provide: AdminSpoolerService, useValue: { spoolAndDownload } },
      ],
    });
    service = TestBed.inject(AdminVehiclesService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('sends the viewed tenant as query parameter on reads', () => {
    service.list({ search: 'M-AB', limit: 25 }, 'all').subscribe();

    const req = http.expectOne((r) => r.url === base);

    expect(req.request.params.get('viewTenantId')).toBe('all');
    expect(req.request.params.get('search')).toBe('M-AB');
    req.flush({ items: [], total: 0, limit: 25, offset: 0 });
  });

  it('sends the written tenant in the body', () => {
    service.create({ licensePlate: 'M-AB 1' } as never, 'forepath').subscribe();

    const req = http.expectOne((r) => r.url === base && r.method === 'POST');

    expect(req.request.body).toEqual(expect.objectContaining({ licensePlate: 'M-AB 1', viewTenantId: 'forepath' }));
    req.flush({});
  });

  it('pages the maintenance, driver and licence check lists on the server', () => {
    service
      .listMaintenanceItems({ vehicleId: 'v1', dueOnly: true, search: 'HU', limit: 25, offset: 50 }, 'all')
      .subscribe();

    const items = http.expectOne((r) => r.url === `${base}/maintenance/items`);

    expect(items.request.params.get('dueOnly')).toBe('true');
    expect(items.request.params.get('limit')).toBe('25');
    expect(items.request.params.get('offset')).toBe('50');
    expect(items.request.params.get('viewTenantId')).toBe('all');
    items.flush({ items: [], total: 0, limit: 25, offset: 50 });

    service.listDrivers({ checkState: 'attention', search: 'Erika', limit: 10, offset: 0 }).subscribe();
    http
      .expectOne(
        (r) =>
          r.url === `${base}/drivers` &&
          r.params.get('checkState') === 'attention' &&
          r.params.get('search') === 'Erika',
      )
      .flush({ items: [], total: 0, limit: 10, offset: 0 });

    service.listLicenceChecks({ driverKey: 'name:erika', limit: 10, offset: 10 }).subscribe();
    http
      .expectOne(
        (r) =>
          r.url === `${base}/licence-checks` &&
          r.params.get('driverKey') === 'name:erika' &&
          r.params.get('offset') === '10',
      )
      .flush({ items: [], total: 0, limit: 10, offset: 10 });
  });

  it('narrows trips, fuel entries, accidents and licence checks to one driver', () => {
    const driverUserId = '7f8b6a52-3c1d-4e2f-9a0b-1c2d3e4f5a6b';
    const byDriver = (url: string) =>
      http.expectOne((r) => r.url === url && r.params.get('driverUserId') === driverUserId);

    service.listTrips({ driverUserId, limit: 5 }).subscribe();
    byDriver(trips).flush({ items: [], total: 0, limit: 5, offset: 0 });
    service.listFuel({ driverUserId }).subscribe();
    byDriver(`${base}/fuel-entries`).flush({ items: [], total: 0, limit: 50, offset: 0 });
    service.listAccidents({ driverUserId, openOnly: true }).subscribe();
    byDriver(`${base}/accidents`).flush({ items: [], total: 0, limit: 50, offset: 0 });
    service.listLicenceChecks({ driverUserId }).subscribe();
    byDriver(`${base}/licence-checks`).flush({ items: [], total: 0, limit: 50, offset: 0 });
  });

  it('uses the logbook endpoints', () => {
    service.listTrips({ vehicleId: 'v1' } as never).subscribe();
    http.expectOne((r) => r.url === trips && r.params.get('vehicleId') === 'v1').flush({ items: [], total: 0 });
    service.voidTrip('t1', 'Wrong vehicle').subscribe();
    http.expectOne((r) => r.url === `${trips}/t1/void` && r.body.reason === 'Wrong vehicle').flush({});
    service.tripRevisions('t1').subscribe();
    http.expectOne(`${trips}/t1/revisions`).flush([]);
  });

  it('downloads documents through the spooler and previews photos directly', () => {
    service.downloadLogbook('v1', 2026).subscribe();
    http
      .expectOne((r) => r.url === `${base}/v1/logbook/spool` && r.method === 'POST' && r.body.year === 2026)
      .flush({});
    service.downloadAccidentReport('a1').subscribe();
    http.expectOne((r) => r.url === `${base}/accidents/a1/report/spool` && r.method === 'POST').flush({});
    service.downloadAttachment('f1').subscribe();
    http.expectOne((r) => r.url === `${base}/attachments/f1/spool` && r.method === 'POST').flush({});
    expect(spoolAndDownload).toHaveBeenCalledTimes(3);

    service.previewAttachment('f1').subscribe();
    http.expectOne((r) => r.url === `${base}/attachments/f1/preview` && r.method === 'GET').flush(new Blob(['x']));
  });
});
