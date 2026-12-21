import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';

import { AdminArticleOrdersService, ShopService } from './shop.service';

describe('ShopService / AdminArticleOrdersService (withdrawal)', () => {
  const apiUrl = 'http://localhost:3200/api';
  const response = {
    id: 'o1',
    orderNumber: 'ORD-2026-00001',
    status: 'withdrawn',
    withdrawalResult: { invoiceOutcome: 'voided', paymentRefundStatus: 'not_applicable' },
  };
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

  it('narrows the administration order list to one customer', () => {
    TestBed.inject(AdminArticleOrdersService)
      .list({ userId: '7f8b6a52-3c1d-4e2f-9a0b-1c2d3e4f5a6b', status: 'backordered', limit: 5 })
      .subscribe();

    const req = httpMock.expectOne((request) => request.url === `${apiUrl}/admin/billing/article-orders`);

    expect(req.request.params.get('userId')).toBe('7f8b6a52-3c1d-4e2f-9a0b-1c2d3e4f5a6b');
    expect(req.request.params.get('status')).toBe('backordered');
    expect(req.request.params.get('limit')).toBe('5');
    req.flush({ items: [], total: 0 });
  });

  it('withdraws an article order as the customer (no body)', (done) => {
    TestBed.inject(ShopService)
      .withdrawArticleOrder('o1')
      .subscribe((result) => {
        expect(result).toEqual(response);
        done();
      });

    const req = httpMock.expectOne(`${apiUrl}/article-orders/o1/withdraw`);

    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({});
    req.flush(response);
  });

  it('withdraws an article order for the customer as administrator with the note', (done) => {
    TestBed.inject(AdminArticleOrdersService)
      .withdraw('o1', 'Letter of 2026-12-02')
      .subscribe((result) => {
        expect(result).toEqual(response);
        done();
      });

    const req = httpMock.expectOne(`${apiUrl}/admin/billing/article-orders/o1/withdraw`);

    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ note: 'Letter of 2026-12-02' });
    req.flush(response);
  });

  it('sends a null note when the administrator gives none', () => {
    TestBed.inject(AdminArticleOrdersService).withdraw('o1').subscribe();

    const req = httpMock.expectOne(`${apiUrl}/admin/billing/article-orders/o1/withdraw`);

    expect(req.request.body).toEqual({ note: null });
    req.flush(response);
  });
});
