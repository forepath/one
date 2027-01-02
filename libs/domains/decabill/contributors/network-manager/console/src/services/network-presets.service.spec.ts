import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_URL } from '@forepath/shared/frontend/util-contributor-ui';
import type { Observable } from 'rxjs';

import { NetworkPresetsService } from './network-presets.service';

describe('NetworkPresetsService', () => {
  const api = 'https://api.example.com';
  let service: NetworkPresetsService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        NetworkPresetsService,
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_URL, useValue: api },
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

  it('uses the admin area in admin mode', () => {
    const base = `${api}/admin/billing/contributor/addon/network-manager`;

    expectCall(service.listPresets('ips', true), 'GET', `${base}/presets?kind=ips`);
    expectCall(service.listServices(true, 'user-1'), 'GET', `${base}/services?userId=user-1`);
    expectCall(service.resumeRollout('p', true), 'POST', `${base}/presets/p/rollout`);
  });

  it('manages presets', () => {
    const base = `${api}/contributor/addon/network-manager`;
    const content = { name: 'Web', description: '', rules: [] };
    const chosen = { subscriptionId: 's', itemId: 'i', name: 'web-1', subscriptionNumber: null, presetIds: [] };

    expectCall(service.listServices(false), 'GET', `${base}/services`);
    expectCall(service.getPreset('p', false), 'GET', `${base}/presets/p`);
    expectCall(service.createPreset({ kind: 'firewall', ...content }, false), 'POST', `${base}/presets`);
    expectCall(service.updatePreset('p', { version: 2, ...content }, false), 'PUT', `${base}/presets/p`);
    expectCall(service.deletePreset('p', false), 'DELETE', `${base}/presets/p`);
    expectCall(service.assignPreset('p', [chosen], false), 'POST', `${base}/presets/p/services`, {
      services: [{ subscriptionId: 's', itemId: 'i' }],
    });
  });
});
