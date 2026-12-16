import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';

import { CustomerReferencesService } from './customer-references.service';

describe('CustomerReferencesService', () => {
  const apiUrl = 'http://localhost:3200/api';
  let service: CustomerReferencesService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [
        CustomerReferencesService,
        { provide: ENVIRONMENT, useValue: { billing: { urls: { restApi: apiUrl } } } },
      ],
    });
    service = TestBed.inject(CustomerReferencesService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('lists the caller’s own references with filters', () => {
    service.list({ kind: 'customer' }, { kind: 'order', search: ' PO ', limit: 6 }).subscribe();

    const req = httpMock.expectOne((r) => r.url === `${apiUrl}/customer-references`);

    expect(req.request.params.get('kind')).toBe('order');
    expect(req.request.params.get('search')).toBe('PO');
    expect(req.request.params.get('limit')).toBe('6');
    expect(req.request.params.has('userId')).toBe(false);
    req.flush({ items: [], total: 0 });
  });

  it('scopes admin requests to the customer', () => {
    service.list({ kind: 'admin', userId: 'u1' }).subscribe();
    httpMock
      .expectOne((r) => r.url === `${apiUrl}/admin/billing/customer-references` && r.params.get('userId') === 'u1')
      .flush({ items: [], total: 0 });

    service.create({ kind: 'admin', userId: 'u1' }, { kind: 'order', value: 'PO-1' }).subscribe();

    const create = httpMock.expectOne(`${apiUrl}/admin/billing/customer-references`);

    expect(create.request.method).toBe('POST');
    expect(create.request.body).toEqual({ kind: 'order', value: 'PO-1', userId: 'u1' });
    create.flush({});
  });

  it('uploads a document as multipart form data with caption', () => {
    const file = new File(['%PDF-1.4'], 'po.pdf', { type: 'application/pdf' });

    service.uploadDocument({ kind: 'customer' }, 'r1', file, ' Signed ').subscribe();

    const req = httpMock.expectOne(`${apiUrl}/customer-references/r1/documents`);
    const body = req.request.body as FormData;

    expect(body.get('file')).toBeTruthy();
    expect(body.get('caption')).toBe('Signed');
    req.flush({});
  });

  it('downloads and deletes documents and references', () => {
    service.downloadDocument({ kind: 'customer' }, 'd1').subscribe();
    expect(httpMock.expectOne(`${apiUrl}/customer-references/documents/d1/download`).request.responseType).toBe('blob');
    service.deleteDocument({ kind: 'admin', userId: 'u1' }, 'd1').subscribe();
    expect(httpMock.expectOne(`${apiUrl}/admin/billing/customer-references/documents/d1`).request.method).toBe(
      'DELETE',
    );
    service.delete({ kind: 'customer' }, 'r1').subscribe();
    expect(httpMock.expectOne(`${apiUrl}/customer-references/r1`).request.method).toBe('DELETE');
    service.update({ kind: 'customer' }, 'r1', { label: 'Frame' }).subscribe();
    expect(httpMock.expectOne(`${apiUrl}/customer-references/r1`).request.method).toBe('PATCH');
  });

  it('updates subscription references on the customer or admin route', () => {
    service.updateSubscriptionReferences({ kind: 'customer' }, 's1', { orderReference: 'PO-2' }).subscribe();

    const own = httpMock.expectOne(`${apiUrl}/subscriptions/s1/references`);

    expect(own.request.method).toBe('PUT');
    expect(own.request.body).toEqual({ customerReferences: { orderReference: 'PO-2' } });
    own.flush({});

    service.updateSubscriptionReferences({ kind: 'admin', userId: 'u1' }, 's1', {}).subscribe();
    httpMock.expectOne(`${apiUrl}/admin/billing/subscriptions/s1/references`).flush({});
  });
});
