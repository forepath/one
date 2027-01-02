import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';

import { AdminDocumentTemplatesService } from './admin-document-templates.service';

describe('AdminDocumentTemplatesService', () => {
  const base = 'http://api/admin/billing/document-templates';
  let service: AdminDocumentTemplatesService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ENVIRONMENT, useValue: { billing: { urls: { restApi: 'http://api' } } } },
      ],
    });
    service = TestBed.inject(AdminDocumentTemplatesService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('lists, creates, gets and saves templates', () => {
    service.list({ limit: 25, offset: 0 }).subscribe();
    const list = http.expectOne((request) => request.url === base);

    expect(list.request.params.get('limit')).toBe('25');
    list.flush({ items: [], total: 0, limit: 25, offset: 0 });

    service.create({ name: 'Service agreement' }).subscribe();
    const create = http.expectOne(base);

    expect(create.request.method).toBe('POST');
    create.flush({ id: 't1' });

    service.get('t1').subscribe();
    http.expectOne(`${base}/t1`).flush({ id: 't1' });

    service.update('t1', { description: null }, 'v1').subscribe();
    const update = http.expectOne(`${base}/t1`);

    expect(update.request.method).toBe('PUT');
    expect(update.request.headers.get('X-Entry-Version')).toBe('v1');
    expect(update.request.body).toEqual({ description: null });
    update.flush({ id: 't1' });
  });

  it('publishes, archives and reads versions', () => {
    service.publish('t1').subscribe();
    expect(http.expectOne(`${base}/t1/publish`).request.method).toBe('POST');

    service.archive('t1').subscribe();
    expect(http.expectOne(`${base}/t1/archive`).request.method).toBe('POST');

    service.unarchive('t1').subscribe();
    expect(http.expectOne(`${base}/t1/unarchive`).request.method).toBe('POST');

    service.listVersions('t1').subscribe();
    http.expectOne(`${base}/t1/versions`).flush([]);

    service.getVersion('t1', 'v1').subscribe();
    http.expectOne(`${base}/t1/versions/v1`).flush({ id: 'v1' });
  });

  it('previews the draft and downloads a specimen as blobs', () => {
    service.preview('t1', 'de').subscribe();
    const preview = http.expectOne(`${base}/t1/preview`);

    expect(preview.request.method).toBe('POST');
    expect(preview.request.body).toEqual({ language: 'de' });
    expect(preview.request.responseType).toBe('blob');
    preview.flush(new Blob(['%PDF']));

    service.downloadSpecimen('t1', 'v1', 'en').subscribe();
    const specimen = http.expectOne((request) => request.url === `${base}/t1/versions/v1/specimen`);

    expect(specimen.request.params.get('language')).toBe('en');
    expect(specimen.request.responseType).toBe('blob');
    specimen.flush(new Blob(['%PDF']));
  });
});
