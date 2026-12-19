import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';

import { AdminDocumentSourcesService } from './admin-document-sources.service';

describe('AdminDocumentSourcesService', () => {
  const base = 'http://api/admin/billing/document-sources';
  let service: AdminDocumentSourcesService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ENVIRONMENT, useValue: { billing: { urls: { restApi: 'http://api' } } } },
      ],
    });
    service = TestBed.inject(AdminDocumentSourcesService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('uploads the PDF as multipart field "document"', () => {
    const file = new File(['%PDF-1.7'], 'contract.pdf', { type: 'application/pdf' });

    service.upload(file).subscribe((result) => expect(result.pageCount).toBe(2));

    const req = http.expectOne(base);

    expect(req.request.method).toBe('POST');
    expect(req.request.body instanceof FormData).toBe(true);
    expect((req.request.body as FormData).get('document')).toBeTruthy();
    req.flush({ storedFileId: 's1', pageCount: 2, fileName: 'contract.pdf' });
  });

  it('downloads the uploaded PDF as bytes', () => {
    service.download('s1').subscribe();

    const req = http.expectOne(`${base}/s1`);

    expect(req.request.responseType).toBe('arraybuffer');
    req.flush(new ArrayBuffer(4));
  });
});
