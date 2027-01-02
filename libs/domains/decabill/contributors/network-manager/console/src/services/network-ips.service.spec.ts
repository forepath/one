import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_URL } from '@forepath/shared/frontend/util-contributor-ui';
import type { Observable } from 'rxjs';

import { NetworkIpsService } from './network-ips.service';

describe('NetworkIpsService', () => {
  const api = 'https://api.example.com';
  const own = { subscriptionId: 'sub-1', itemId: 'item-1', adminMode: false };
  const item = `${api}/subscriptions/sub-1/items/item-1/network-manager`;
  let service: NetworkIpsService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        NetworkIpsService,
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_URL, useValue: api },
      ],
    });
    service = TestBed.inject(NetworkIpsService);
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
    expectCall(service.getState(own), 'GET', `${item}/ips`);
    expectCall(service.enable(own, 'block'), 'POST', `${item}/ips/enable`, { mode: 'block' });
    expectCall(service.disable(own), 'POST', `${item}/ips/disable`);
    expectCall(service.saveSettings(own, { allowlist: [] }), 'PUT', `${item}/ips/settings`, { allowlist: [] });
    expectCall(service.blockAddress(own, '198.51.100.7'), 'POST', `${item}/ips/block`, { address: '198.51.100.7' });
    expectCall(service.unblockAddress(own, '198.51.100.7'), 'POST', `${item}/ips/unblock`);
  });

  it('uses the admin area in admin mode', () => {
    expectCall(
      service.getState({ ...own, adminMode: true }),
      'GET',
      `${api}/admin/billing/subscriptions/sub-1/items/item-1/network-manager/ips`,
    );
  });
});
