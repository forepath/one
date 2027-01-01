import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import type { Observable } from 'rxjs';

import { NetworkPresetsService } from './network-presets.service';

describe('NetworkPresetsService', () => {
  const api = 'https://api.example.com';
  const own = { subscriptionId: 'sub-1', itemId: 'item-1', adminMode: false };
  const item = `${api}/subscriptions/sub-1/items/item-1/network-manager`;
  let service: NetworkPresetsService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ENVIRONMENT, useValue: { billing: { urls: { restApi: api } } } },
      ],
    });
    service = TestBed.inject(NetworkPresetsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  function expectCall(request: Observable<unknown>, method: string, url: string, body?: unknown): void {
    request.subscribe();

    const call = http.expectOne((candidate) => candidate.urlWithParams === url && candidate.method === method);

    if (body !== undefined) expect(call.request.body).toEqual(body);

    call.flush({});
  }

  it('talks to IDS / IPS of the service', () => {
    expectCall(service.ips(own), 'GET', `${item}/ips`);
    expectCall(service.enableIps(own, 'block'), 'POST', `${item}/ips/enable`, { mode: 'block' });
    expectCall(service.disableIps(own), 'POST', `${item}/ips/disable`);
    expectCall(service.saveIps(own, { allowlist: [] }), 'PUT', `${item}/ips/settings`, { allowlist: [] });
    expectCall(service.blockAddress(own, '198.51.100.7'), 'POST', `${item}/ips/block`, { address: '198.51.100.7' });
    expectCall(service.unblockAddress(own, '198.51.100.7'), 'POST', `${item}/ips/unblock`);
  });

  it('manages the presets of the service', () => {
    expectCall(service.servicePresets(own), 'GET', `${item}/presets`);
    expectCall(service.attachPreset(own, 'p'), 'POST', `${item}/presets`, { presetId: 'p' });
    expectCall(service.saveOverrides(own, 'a', { r: false }), 'PUT', `${item}/presets/a/overrides`, {
      overrides: { r: false },
    });
    expectCall(service.updateServicePreset(own, 'a'), 'POST', `${item}/presets/a/update`);
    expectCall(service.detachPreset(own, 'a'), 'DELETE', `${item}/presets/a`);
  });

  it('uses the admin area in admin mode', () => {
    const base = `${api}/admin/billing/contributor/addon/network-manager`;

    expectCall(
      service.ips({ ...own, adminMode: true }),
      'GET',
      `${api}/admin/billing/subscriptions/sub-1/items/item-1/network-manager/ips`,
    );
    expectCall(service.presets('ips', true), 'GET', `${base}/presets?kind=ips`);
    expectCall(service.services(true, 'user-1'), 'GET', `${base}/services?userId=user-1`);
    expectCall(service.resumeRollout('p', true), 'POST', `${base}/presets/p/rollout`);
  });

  it('manages presets', () => {
    const base = `${api}/contributor/addon/network-manager`;
    const content = { name: 'Web', description: '', rules: [] };
    const chosen = { subscriptionId: 's', itemId: 'i', name: 'web-1', subscriptionNumber: null, presetIds: [] };

    expectCall(service.services(false), 'GET', `${base}/services`);
    expectCall(service.preset('p', false), 'GET', `${base}/presets/p`);
    expectCall(service.createPreset({ kind: 'firewall', ...content }, false), 'POST', `${base}/presets`);
    expectCall(service.updatePreset('p', { version: 2, ...content }, false), 'PUT', `${base}/presets/p`);
    expectCall(service.deletePreset('p', false), 'DELETE', `${base}/presets/p`);
    expectCall(service.assignPreset('p', [chosen], false), 'POST', `${base}/presets/p/services`, {
      services: [{ subscriptionId: 's', itemId: 'i' }],
    });
  });
});
