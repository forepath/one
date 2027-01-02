import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';

import { AdminLinkedDocumentsService } from './admin-linked-documents.service';

describe('AdminLinkedDocumentsService', () => {
  it('lists the documents of one record', () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ENVIRONMENT, useValue: { billing: { urls: { restApi: 'http://api' } } } },
      ],
    });

    const http = TestBed.inject(HttpTestingController);

    TestBed.inject(AdminLinkedDocumentsService)
      .list('offer', 'o1', { limit: 10, offset: 0, search: ' nda ' })
      .subscribe();

    const { request } = http.expectOne(({ url }) => url === 'http://api/admin/billing/documents');

    expect(request.params.toString()).toBe('linkType=offer&targetId=o1&limit=10&offset=0&search=nda');
    http.verify();
  });
});
