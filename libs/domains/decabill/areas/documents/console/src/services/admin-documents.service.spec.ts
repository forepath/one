import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';

import { AdminDocumentsService } from './admin-documents.service';

describe('AdminDocumentsService', () => {
  const base = 'http://api/admin/billing/documents';
  let service: AdminDocumentsService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ENVIRONMENT, useValue: { billing: { urls: { restApi: 'http://api' } } } },
      ],
    });
    service = TestBed.inject(AdminDocumentsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('lists with status, search and link filters', () => {
    service
      .list({ limit: 25, offset: 25, status: 'in_progress', search: ' nda ', linkType: 'offer', targetId: 'o1' })
      .subscribe();

    const req = http.expectOne((request) => request.url === base);

    expect(req.request.params.get('status')).toBe('in_progress');
    expect(req.request.params.get('search')).toBe('nda');
    expect(req.request.params.get('linkType')).toBe('offer');
    expect(req.request.params.get('targetId')).toBe('o1');
    expect(req.request.params.get('offset')).toBe('25');
    req.flush({ items: [], total: 0, limit: 25, offset: 25 });
  });

  it('creates, reads, saves and deletes drafts', () => {
    service.create({ title: 'NDA' }).subscribe();
    expect(http.expectOne(base).request.method).toBe('POST');

    service.get('d1').subscribe();
    expect(http.expectOne(`${base}/d1`).request.method).toBe('GET');

    service.update('d1', { title: 'X' }, 'v1').subscribe();
    const update = http.expectOne(`${base}/d1`);

    expect(update.request.method).toBe('PUT');
    expect(update.request.headers.get('X-Entry-Version')).toBe('v1');
    expect(update.request.body).toEqual({ title: 'X' });

    service.delete('d1').subscribe();
    expect(http.expectOne(`${base}/d1`).request.method).toBe('DELETE');
  });

  it('previews unsaved state as a blob', () => {
    service.preview('d1', { title: 'T' }).subscribe();

    const req = http.expectOne(`${base}/d1/preview`);

    expect(req.request.body).toEqual({ title: 'T' });
    expect(req.request.responseType).toBe('blob');
  });

  it('runs the signing actions', () => {
    service.send('d1').subscribe();
    expect(http.expectOne(`${base}/d1/send`).request.method).toBe('POST');

    service.void('d1', 'Wrong').subscribe();
    expect(http.expectOne(`${base}/d1/void`).request.body).toEqual({ reason: 'Wrong' });

    service.replaceParty('d1', 'p1', { kind: 'external', name: 'A', email: 'a@b.c' }).subscribe();
    expect(http.expectOne(`${base}/d1/parties/p1/replace`).request.body).toEqual({
      kind: 'external',
      name: 'A',
      email: 'a@b.c',
    });

    service.resend('d1', 'p1').subscribe();
    expect(http.expectOne(`${base}/d1/resend/p1`).request.method).toBe('POST');
  });

  it('downloads, links and delivers', () => {
    service.downloadContent('d1').subscribe();
    expect(http.expectOne(`${base}/d1/content`).request.responseType).toBe('blob');

    service.downloadFinal('d1').subscribe();
    expect(http.expectOne(`${base}/d1/final`).request.responseType).toBe('blob');

    service.addLink('d1', { linkType: 'offer', targetId: 'o1' }).subscribe();
    expect(http.expectOne(`${base}/d1/links`).request.body).toEqual({ linkType: 'offer', targetId: 'o1' });

    service.removeLink('d1', 'l1').subscribe();
    expect(http.expectOne(`${base}/d1/links/l1`).request.method).toBe('DELETE');

    service.deliver('d1', 'letter').subscribe();
    expect(http.expectOne(`${base}/d1/deliver`).request.body).toEqual({ channel: 'letter' });

    service.spoolPdf('d1').subscribe();
    expect(http.expectOne(`${base}/d1/pdf/spool`).request.body).toEqual({ document: 'final' });
  });
});
