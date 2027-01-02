import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';

import { AdminShipmentsService, ShipmentsService } from './shipments.service';

describe('shipments services', () => {
  const apiUrl = 'http://localhost:3200/api';
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [{ provide: ENVIRONMENT, useValue: { billing: { urls: { restApi: apiUrl } } } }],
    });
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('lists the own shipments with paging only', () => {
    TestBed.inject(ShipmentsService).list({ limit: 25, offset: 50, search: 'ignored' }).subscribe();

    const req = httpMock.expectOne((request) => request.url === `${apiUrl}/shipments`);

    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('limit')).toBe('25');
    expect(req.request.params.get('offset')).toBe('50');
    expect(req.request.params.has('search')).toBe(false);
    req.flush({ items: [], total: 0 });
  });

  it('lists admin shipments with status and search', () => {
    TestBed.inject(AdminShipmentsService).list({ status: 'open', search: ' SHP ', limit: 10 }).subscribe();

    const req = httpMock.expectOne((request) => request.url === `${apiUrl}/admin/billing/shipments`);

    expect(req.request.params.get('status')).toBe('open');
    expect(req.request.params.get('search')).toBe('SHP');
    expect(req.request.params.has('offset')).toBe(false);
    req.flush({ items: [], total: 0 });
  });

  it('narrows the admin shipments to one customer and omits the filter otherwise', () => {
    const service = TestBed.inject(AdminShipmentsService);

    service.list({ userId: '7f8b6a52-3c1d-4e2f-9a0b-1c2d3e4f5a6b' }).subscribe();
    httpMock
      .expectOne(
        (request) =>
          request.url === `${apiUrl}/admin/billing/shipments` &&
          request.params.get('userId') === '7f8b6a52-3c1d-4e2f-9a0b-1c2d3e4f5a6b',
      )
      .flush({ items: [], total: 0 });

    service.list({}).subscribe();
    httpMock
      .expectOne((request) => request.url === `${apiUrl}/admin/billing/shipments` && !request.params.has('userId'))
      .flush({ items: [], total: 0 });
  });

  it('caps the admin search at 200 characters', () => {
    TestBed.inject(AdminShipmentsService)
      .list({ search: ` ${'x'.repeat(250)} ` })
      .subscribe();

    const req = httpMock.expectOne((request) => request.url === `${apiUrl}/admin/billing/shipments`);

    expect(req.request.params.get('search')).toBe('x'.repeat(200));
    req.flush({ items: [], total: 0 });
  });

  it('calls the admin endpoints', () => {
    const service = TestBed.inject(AdminShipmentsService);
    const base = `${apiUrl}/admin/billing/shipments`;

    service.summary().subscribe();
    httpMock.expectOne({ method: 'GET', url: `${base}/summary` }).flush({ open: 0, shipped: 0, delivered: 0 });

    service.listForRequest('r1').subscribe();
    httpMock.expectOne({ method: 'GET', url: `${base}/for-request/r1` }).flush([]);

    service.listCarriers().subscribe();
    httpMock.expectOne({ method: 'GET', url: `${base}/carriers` }).flush([]);

    service.listCandidates('s1').subscribe();
    httpMock.expectOne({ method: 'GET', url: `${base}/s1/candidates` }).flush([]);

    service.create({ requestIds: ['r1'] }).subscribe();
    const create = httpMock.expectOne({ method: 'POST', url: base });

    expect(create.request.body).toEqual({ requestIds: ['r1'] });
    create.flush({});

    service.update('s1', { carrier: 'dhl', trackingNumber: '123' }).subscribe();
    const update = httpMock.expectOne({ method: 'POST', url: `${base}/s1` });

    expect(update.request.body).toEqual({ carrier: 'dhl', trackingNumber: '123' });
    update.flush({});

    service.addRequests('s1', { requestIds: ['r2'] }).subscribe();
    httpMock.expectOne({ method: 'POST', url: `${base}/s1/requests` }).flush({});

    service.removeRequest('s1', 'r2').subscribe();
    httpMock.expectOne({ method: 'POST', url: `${base}/s1/requests/r2/remove` }).flush({});

    service.ship('s1').subscribe();
    const ship = httpMock.expectOne({ method: 'POST', url: `${base}/s1/ship` });

    expect(ship.request.body).toEqual({});
    ship.flush({});

    service.deliver('s1').subscribe();
    httpMock.expectOne({ method: 'POST', url: `${base}/s1/deliver` }).flush({});

    service.delete('s1').subscribe();
    httpMock.expectOne({ method: 'DELETE', url: `${base}/s1` }).flush(null);
  });
});
