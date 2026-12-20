import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';

import { AdminBackordersService } from './admin-backorders.service';
import { AdminArticleOrdersService } from './shop.service';

describe('AdminBackordersService', () => {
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

  it('lists backorders with kind, status, search and paging', () => {
    TestBed.inject(AdminBackordersService)
      .list({ kind: 'article', status: 'backordered', search: ' ORD-1 ', limit: 25, offset: 50 })
      .subscribe();

    const req = httpMock.expectOne((request) => request.url === `${apiUrl}/admin/billing/backorders`);

    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('kind')).toBe('article');
    expect(req.request.params.get('status')).toBe('backordered');
    expect(req.request.params.get('search')).toBe('ORD-1');
    expect(req.request.params.get('limit')).toBe('25');
    expect(req.request.params.get('offset')).toBe('50');
    req.flush({ items: [], total: 0 });
  });

  it('narrows the list to one customer', () => {
    TestBed.inject(AdminBackordersService).list({ userId: '7f8b6a52-3c1d-4e2f-9a0b-1c2d3e4f5a6b' }).subscribe();

    const req = httpMock.expectOne((request) => request.url === `${apiUrl}/admin/billing/backorders`);

    expect(req.request.params.get('userId')).toBe('7f8b6a52-3c1d-4e2f-9a0b-1c2d3e4f5a6b');
    req.flush({ items: [], total: 0 });
  });

  it('omits empty filters', () => {
    TestBed.inject(AdminBackordersService).list({ search: '  ', limit: 10 }).subscribe();

    const req = httpMock.expectOne((request) => request.url === `${apiUrl}/admin/billing/backorders`);

    expect(req.request.params.has('kind')).toBe(false);
    expect(req.request.params.has('status')).toBe(false);
    expect(req.request.params.has('search')).toBe(false);
    expect(req.request.params.has('offset')).toBe(false);
    expect(req.request.params.has('userId')).toBe(false);
    req.flush({ items: [], total: 0 });
  });

  it('caps the search at 200 characters', () => {
    TestBed.inject(AdminBackordersService)
      .list({ search: ` ${'x'.repeat(250)} ` })
      .subscribe();

    const req = httpMock.expectOne((request) => request.url === `${apiUrl}/admin/billing/backorders`);

    expect(req.request.params.get('search')).toBe('x'.repeat(200));
    req.flush({ items: [], total: 0 });
  });

  it('loads the summary', () => {
    TestBed.inject(AdminBackordersService).summary().subscribe();

    httpMock
      .expectOne({ method: 'GET', url: `${apiUrl}/admin/billing/backorders/summary` })
      .flush({ planWaiting: 0, planRetrying: 0, planFailed: 0, articleBackordered: 0 });
  });

  it('retries a backordered article order', () => {
    TestBed.inject(AdminArticleOrdersService).retry('o1').subscribe();

    const req = httpMock.expectOne({ method: 'POST', url: `${apiUrl}/admin/billing/article-orders/o1/retry` });

    expect(req.request.body).toEqual({});
    req.flush({ id: 'o1', status: 'backordered' });
  });
});
