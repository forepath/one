import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';

import { AdminSigningKeysService } from './admin-signing-keys.service';

describe('AdminSigningKeysService', () => {
  const base = 'http://api/admin/billing/signing-keys';
  let service: AdminSigningKeysService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ENVIRONMENT, useValue: { billing: { urls: { restApi: 'http://api' } } } },
      ],
    });
    service = TestBed.inject(AdminSigningKeysService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('lists keys with kind, limit and offset', () => {
    service.list({ kind: 'platform_seal', limit: 25, offset: 50 }).subscribe((page) => expect(page.total).toBe(0));

    const req = http.expectOne((r) => r.url === base);

    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('kind')).toBe('platform_seal');
    expect(req.request.params.get('ownerType')).toBeNull();
    expect(req.request.params.get('limit')).toBe('25');
    expect(req.request.params.get('offset')).toBe('50');
    req.flush({ items: [], total: 0, limit: 25, offset: 50 });
  });

  it('passes a trimmed search term and drops a blank one', () => {
    service.list({ search: ' ab:cd ' }).subscribe();

    const req = http.expectOne((r) => r.url === base);

    expect(req.request.params.get('search')).toBe('ab:cd');
    req.flush({ items: [], total: 0, limit: 50, offset: 0 });

    service.list({ search: '  ' }).subscribe();
    expect(http.expectOne(base).request.params.keys()).toEqual([]);
  });

  it('lists all keys without query parameters', () => {
    service.list().subscribe();

    const req = http.expectOne(base);

    expect(req.request.params.keys()).toEqual([]);
    req.flush({ items: [], total: 0, limit: 50, offset: 0 });
  });

  it('rotates the platform key', () => {
    service.rotatePlatformKey().subscribe((key) => expect(key.id).toBe('k2'));

    const req = http.expectOne(`${base}/platform/rotate`);

    expect(req.request.method).toBe('POST');
    req.flush({ id: 'k2' });
  });

  it('downloads the root certificates as blob', () => {
    service.downloadRootCertificates().subscribe();

    const req = http.expectOne(`${base}/root-certificates`);

    expect(req.request.responseType).toBe('blob');
    req.flush(new Blob(['-----BEGIN CERTIFICATE-----']));
  });
});
