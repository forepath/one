import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';

import { AdminLinkedDocumentsService } from './admin-linked-documents.service';
import { DocumentVerificationService } from './document-verification.service';
import { DocumentsService } from './documents.service';

describe('Documents services', () => {
  let httpMock: HttpTestingController;
  const apiUrl = 'http://localhost:3200/api';

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [{ provide: ENVIRONMENT, useValue: { billing: { urls: { restApi: apiUrl } } } }],
    });
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  describe('DocumentsService', () => {
    it('lists with paging, status and search', () => {
      TestBed.inject(DocumentsService)
        .list({ limit: 10, offset: 20, status: 'in_progress', search: ' x ' })
        .subscribe();
      const request = httpMock.expectOne((req) => req.url === `${apiUrl}/documents`);

      expect(request.request.params.get('limit')).toBe('10');
      expect(request.request.params.get('offset')).toBe('20');
      expect(request.request.params.get('status')).toBe('in_progress');
      expect(request.request.params.get('search')).toBe('x');
      request.flush({ items: [], total: 0, limit: 10, offset: 20 });
    });

    it('gets one document and downloads its PDFs as blobs', () => {
      const service = TestBed.inject(DocumentsService);

      service.get('d1').subscribe();
      httpMock.expectOne(`${apiUrl}/documents/d1`).flush({});
      service.downloadContent('d1').subscribe();
      expect(httpMock.expectOne(`${apiUrl}/documents/d1/content`).request.responseType).toBe('blob');
      service.downloadFinal('d1').subscribe();
      expect(httpMock.expectOne(`${apiUrl}/documents/d1/final`).request.responseType).toBe('blob');
    });
  });

  describe('DocumentVerificationService', () => {
    it('posts the file as multipart `document`', () => {
      const file = new File([new Uint8Array([1])], 'a.pdf', { type: 'application/pdf' });

      TestBed.inject(DocumentVerificationService).verifyFile(file).subscribe();
      const request = httpMock.expectOne(`${apiUrl}/public/documents/verify`);

      expect((request.request.body as FormData).get('document')).toBeTruthy();
      request.flush({ verdict: 'unknown', signatures: [] });
    });

    it('looks up a Document ID', () => {
      TestBed.inject(DocumentVerificationService).lookupDocumentId(' ABC1234 ').subscribe();
      const request = httpMock.expectOne((req) => req.url === `${apiUrl}/public/documents/verify/document-id`);

      expect(request.request.params.get('documentId')).toBe('ABC1234');
      request.flush({ found: false });
    });
  });

  describe('AdminLinkedDocumentsService', () => {
    it('lists the documents of one link target', () => {
      TestBed.inject(AdminLinkedDocumentsService)
        .list('offer', 'o1', { limit: 5, offset: 0, search: 'nda' })
        .subscribe();
      const request = httpMock.expectOne((req) => req.url === `${apiUrl}/admin/billing/documents`);

      expect(request.request.params.get('linkType')).toBe('offer');
      expect(request.request.params.get('targetId')).toBe('o1');
      expect(request.request.params.get('limit')).toBe('5');
      expect(request.request.params.get('search')).toBe('nda');
      request.flush({ items: [], total: 0, limit: 5, offset: 0 });
    });
  });
});
