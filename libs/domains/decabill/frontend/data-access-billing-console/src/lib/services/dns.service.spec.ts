import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';

import { AdminDnsZonesService, normalizeDnsError } from './dns.service';

describe('DNS services', () => {
  let zones: AdminDnsZonesService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ENVIRONMENT, useValue: { billing: { urls: { restApi: 'http://api' } } } },
      ],
    });
    zones = TestBed.inject(AdminDnsZonesService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('lists zones with filters', () => {
    zones.listZones({ kind: 'customer', search: ' ex ' }).subscribe();

    const req = http.expectOne((r) => r.url === 'http://api/admin/billing/dns/zones');

    expect(req.request.params.get('kind')).toBe('customer');
    expect(req.request.params.get('search')).toBe('ex');
    req.flush([]);
  });

  it('deletes zones at the provider only on request', () => {
    zones.deleteZone('z1', true).subscribe();
    const req = http.expectOne((r) => r.url === 'http://api/admin/billing/dns/zones/z1');

    expect(req.request.method).toBe('DELETE');
    expect(req.request.params.get('deleteAtProvider')).toBe('true');
    req.flush(null);

    zones.deleteZone('z2').subscribe();
    expect(http.expectOne('http://api/admin/billing/dns/zones/z2').request.params.has('deleteAtProvider')).toBe(false);
  });

  it('replaces plan offers with plan id and label mode only', () => {
    zones.setPlanOffers('z1', [{ planId: 'p1', planName: 'Plan', labelMode: 'custom' }]).subscribe();

    const req = http.expectOne('http://api/admin/billing/dns/zones/z1/plans');

    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ offers: [{ planId: 'p1', labelMode: 'custom' }] });
    req.flush([]);
  });

  it('reads and replaces the zones of one plan without the display names', () => {
    zones.getPlanZoneOffers('p1').subscribe();
    http.expectOne('http://api/admin/billing/dns/plans/p1/zones').flush([]);

    zones.setPlanZoneOffers('p1', [{ zoneId: 'z1', zoneName: 'apps.example.com', labelMode: 'generated' }]).subscribe();

    const req = http.expectOne('http://api/admin/billing/dns/plans/p1/zones');

    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ offers: [{ zoneId: 'z1', labelMode: 'generated' }] });
    req.flush([]);
  });

  it('normalizes API errors', () => {
    expect(normalizeDnsError({ error: { message: ['a', 'b'] } })).toBe('a, b');
    expect(normalizeDnsError({ error: { message: 'x' } })).toBe('x');
    expect(normalizeDnsError(new Error('boom'))).toBe('boom');
  });
});
