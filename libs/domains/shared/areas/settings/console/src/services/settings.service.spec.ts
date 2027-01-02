import { provideHttpClient, withXhr } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { SETTINGS_ENVIRONMENT } from '../constants/settings.tokens';

import { SettingsService } from './settings.service';

describe('SettingsService', () => {
  let service: SettingsService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withXhr()),
        provideHttpClientTesting(),
        SettingsService,
        { provide: SETTINGS_ENVIRONMENT, useValue: { apiUrl: 'http://api', basePath: 'admin/settings' } },
      ],
    });
    service = TestBed.inject(SettingsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('loads the level that the server chooses', () => {
    service.getOverview(null).subscribe();

    expect(http.expectOne('http://api/admin/settings').request.params.keys()).toEqual([]);
  });

  it('saves a value for a tenant, with the version that the person has seen', () => {
    service
      .saveChange({
        key: 'SMTP_HOST',
        value: 'smtp.acme.test',
        version: 'v1',
        target: { level: 'tenant', tenantId: 'acme' },
      })
      .subscribe();
    const { request } = http.expectOne(({ url }) => url === 'http://api/admin/settings/SMTP_HOST');

    expect([request.method, request.body]).toEqual(['PUT', { value: 'smtp.acme.test' }]);
    expect(request.params.toString()).toBe('level=tenant&viewTenantId=acme');
    expect(request.headers.get('X-Entry-Version')).toBe('v1');
  });

  it('removes the value for all tenants, without naming one', () => {
    service
      .saveChange({ key: 'SMTP_HOST', value: null, version: 'v1', target: { level: 'global', tenantId: 'acme' } })
      .subscribe();
    const { request } = http.expectOne(({ url }) => url === 'http://api/admin/settings/SMTP_HOST');

    expect(request.method).toBe('DELETE');
    expect(request.params.toString()).toBe('level=global');
    expect(request.headers.get('X-Entry-Version')).toBe('v1');
  });
});
