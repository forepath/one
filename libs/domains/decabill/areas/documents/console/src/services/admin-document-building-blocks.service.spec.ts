import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';

import { AdminDocumentBuildingBlocksService } from './admin-document-building-blocks.service';

describe('AdminDocumentBuildingBlocksService', () => {
  const base = 'http://api/admin/billing/document-building-blocks';
  let service: AdminDocumentBuildingBlocksService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ENVIRONMENT, useValue: { billing: { urls: { restApi: 'http://api' } } } },
      ],
    });
    service = TestBed.inject(AdminDocumentBuildingBlocksService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('lists one page with search and archived flag', () => {
    service.list({ limit: 25, offset: 50, search: ' nda ', includeArchived: true }).subscribe();

    const req = http.expectOne((request) => request.url === base);

    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('limit')).toBe('25');
    expect(req.request.params.get('offset')).toBe('50');
    expect(req.request.params.get('search')).toBe('nda');
    expect(req.request.params.get('includeArchived')).toBe('true');
    req.flush({ items: [], total: 0, limit: 25, offset: 50 });
  });

  it('omits empty list params', () => {
    service.list({ search: '  ' }).subscribe();

    const req = http.expectOne(base);

    expect(req.request.params.keys()).toEqual([]);
    req.flush({ items: [], total: 0, limit: 25, offset: 0 });
  });

  it('creates, gets and saves the draft', () => {
    service.create({ name: 'NDA' }).subscribe();
    const create = http.expectOne(base);

    expect(create.request.method).toBe('POST');
    expect(create.request.body).toEqual({ name: 'NDA' });
    create.flush({ id: 'b1' });

    service.get('b1').subscribe();
    http.expectOne(`${base}/b1`).flush({ id: 'b1' });

    service.update('b1', { locked: false }, 'v1').subscribe();
    const update = http.expectOne(`${base}/b1`);

    expect(update.request.method).toBe('PUT');
    expect(update.request.headers.get('X-Entry-Version')).toBe('v1');
    expect(update.request.body).toEqual({ locked: false });
    update.flush({ id: 'b1' });
  });

  it('publishes, archives, unarchives and lists versions', () => {
    service.publish('b1').subscribe();
    expect(http.expectOne(`${base}/b1/publish`).request.method).toBe('POST');

    service.archive('b1').subscribe();
    expect(http.expectOne(`${base}/b1/archive`).request.method).toBe('POST');

    service.unarchive('b1').subscribe();
    expect(http.expectOne(`${base}/b1/unarchive`).request.method).toBe('POST');

    service.listVersions('b1').subscribe();
    expect(http.expectOne(`${base}/b1/versions`).request.method).toBe('GET');

    service.getVersion('b1', 'v1').subscribe();
    expect(http.expectOne(`${base}/b1/versions/v1`).request.method).toBe('GET');
  });
});
