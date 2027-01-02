import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_URL } from '@forepath/shared/frontend/util-contributor-ui';
import type { Observable } from 'rxjs';

import { NetworkServicePresetsService } from './network-service-presets.service';

describe('NetworkServicePresetsService', () => {
  const api = 'https://api.example.com';
  const own = { subscriptionId: 'sub-1', itemId: 'item-1', adminMode: false };
  const item = `${api}/subscriptions/sub-1/items/item-1/network-manager`;
  let service: NetworkServicePresetsService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        NetworkServicePresetsService,
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_URL, useValue: api },
      ],
    });
    service = TestBed.inject(NetworkServicePresetsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  function expectCall(request: Observable<unknown>, method: string, url: string, body?: unknown): void {
    request.subscribe();

    const call = http.expectOne((candidate) => candidate.urlWithParams === url && candidate.method === method);

    if (body !== undefined) expect(call.request.body).toEqual(body);

    call.flush({});
  }

  it('manages the presets of the service', () => {
    expectCall(service.listPresets(own), 'GET', `${item}/presets`);
    expectCall(service.attachPreset(own, 'p'), 'POST', `${item}/presets`, { presetId: 'p' });
    expectCall(service.saveOverrides(own, 'a', { r: false }), 'PUT', `${item}/presets/a/overrides`, {
      overrides: { r: false },
    });
    expectCall(service.updatePreset(own, 'a'), 'POST', `${item}/presets/a/update`);
    expectCall(service.detachPreset(own, 'a'), 'DELETE', `${item}/presets/a`);
  });
});
