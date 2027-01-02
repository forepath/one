import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_URL } from '@forepath/shared/frontend/util-contributor-ui';

import { FilesService } from './files.service';

describe('FilesService', () => {
  const url = 'https://api.example.com/admin/billing/files';
  let service: FilesService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        FilesService,
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_URL, useValue: 'https://api.example.com' },
      ],
    });
    service = TestBed.inject(FilesService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('lists a folder', () => {
    const received = jest.fn();
    const answer = { path: 'customer', view: 'tenant', viewTenantId: 'acme', entries: [] };

    service.listFolder({ path: 'customer', view: 'tenant', viewTenantId: 'acme' }).subscribe(received);
    http.expectOne(`${url}?path=customer&view=tenant&viewTenantId=acme`).flush(answer);
    expect(received).toHaveBeenCalledWith(answer);
  });

  it('sends a file to compare it', () => {
    service.verifyFile(new File([new Uint8Array([1])], 'check.pdf')).subscribe();
    const { request } = http.expectOne(`${url}/verify`);

    expect(request.method).toBe('POST');
    expect(((request.body as FormData).get('document') as File).name).toBe('check.pdf');
  });

  it('downloads files and folders', () => {
    service.downloadFile({ path: 'a.pdf' }).subscribe();
    service.downloadArchive({ path: 'customer' }).subscribe();
    expect(http.expectOne(`${url}/download?path=a.pdf`).request.responseType).toBe('blob');
    expect(http.expectOne(`${url}/archive?path=customer`).request.responseType).toBe('blob');
  });

  it('downloads a file by its document id, with the name of the server', () => {
    const names: string[] = [];

    for (const headers of [{ 'Content-Disposition': 'attachment; filename="invoice.pdf"' }, undefined]) {
      service.downloadByDocumentId(' abcdef1 ').subscribe(({ fileName }) => names.push(fileName));
      http.expectOne(`${url}/by-document-id?documentId=abcdef1`).flush(new Blob(['pdf']), { headers });
    }

    expect(names).toEqual(['invoice.pdf', 'download']);
  });
});
