import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';

import { CartService } from './cart.service';

describe('CartService', () => {
  const apiUrl = 'http://localhost:3200/api';
  let httpMock: HttpTestingController;
  let service: CartService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [{ provide: ENVIRONMENT, useValue: { billing: { urls: { restApi: apiUrl } } } }],
    });
    httpMock = TestBed.inject(HttpTestingController);
    service = TestBed.inject(CartService);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('loads the cart and its summary', () => {
    service.getCart().subscribe();
    service.getSummary().subscribe();

    expect(httpMock.expectOne(`${apiUrl}/cart`).request.method).toBe('GET');
    expect(httpMock.expectOne(`${apiUrl}/cart/summary`).request.method).toBe('GET');
  });

  it('updates and clears the cart', () => {
    service.updateCart({ deliveryAddressId: null, customerNote: 'Gate 2' }).subscribe();
    service.clearCart().subscribe();

    const reqs = httpMock.match(`${apiUrl}/cart`);

    expect(reqs.map((req) => req.request.method)).toEqual(['PUT', 'DELETE']);
    expect(reqs[0]?.request.body).toEqual({ deliveryAddressId: null, customerNote: 'Gate 2' });
  });

  it('adds, changes and removes lines', () => {
    service.addItem({ kind: 'article', articleId: 'a1', quantity: 2 }).subscribe();
    service.updateItem('i1', { quantity: 3 }).subscribe();
    service.removeItem('i1').subscribe();

    const add = httpMock.expectOne(`${apiUrl}/cart/items`);

    expect(add.request.method).toBe('POST');
    expect(add.request.body).toEqual({ kind: 'article', articleId: 'a1', quantity: 2 });

    const lineReqs = httpMock.match(`${apiUrl}/cart/items/i1`);

    expect(lineReqs.map((req) => req.request.method)).toEqual(['PATCH', 'DELETE']);
    expect(lineReqs[0]?.request.body).toEqual({ quantity: 3 });
  });

  it('applies and removes promotion codes', () => {
    service.applyPromotionCode({ code: 'SPRING', conflictResolution: 'replace' }).subscribe();
    service.removePromotionCode('i1').subscribe();

    const apply = httpMock.expectOne(`${apiUrl}/cart/promotion-code`);

    expect(apply.request.method).toBe('POST');
    expect(apply.request.body).toEqual({ code: 'SPRING', conflictResolution: 'replace' });
    expect(httpMock.expectOne(`${apiUrl}/cart/items/i1/promotion-code`).request.method).toBe('DELETE');
  });

  it('checks out with the seen revision and the legal acceptance', () => {
    service.checkout({ revision: 4, acceptLegal: true, termsUrl: 'https://example.com/terms' }).subscribe();

    const req = httpMock.expectOne(`${apiUrl}/cart/checkout`);

    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ revision: 4, acceptLegal: true, termsUrl: 'https://example.com/terms' });
  });
});
