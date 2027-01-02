import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_URL } from '@forepath/shared/frontend/util-contributor-ui';

import { DocumentVerificationService } from './document-verification.service';

describe('DocumentVerificationService', () => {
  let service: DocumentVerificationService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        DocumentVerificationService,
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_URL, useValue: 'http://api' },
      ],
    });
    service = TestBed.inject(DocumentVerificationService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('sends the file as `document`', () => {
    service.verifyFile(new File([new Uint8Array([1])], 'a.pdf', { type: 'application/pdf' })).subscribe();
    const { request } = http.expectOne('http://api/public/documents/verify');

    expect((request.body as FormData).get('document')).toBeTruthy();
  });

  it('looks up a document id', () => {
    const received = jest.fn();

    service.lookupDocumentId(' ABC1234 ').subscribe(received);
    http.expectOne('http://api/public/documents/verify/document-id?documentId=ABC1234').flush({ found: false });
    expect(received).toHaveBeenCalledWith({ found: false });
  });
});
