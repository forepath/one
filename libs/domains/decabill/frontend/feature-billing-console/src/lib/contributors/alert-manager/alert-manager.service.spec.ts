import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import type { Observable } from 'rxjs';

import { AlertManagerService } from './alert-manager.service';

describe('AlertManagerService', () => {
  const api = 'http://localhost:3200/api';
  const customer = `${api}/contributor/addon/alert-manager`;
  const admin = `${api}/admin/billing/contributor/addon/alert-manager`;
  const item = 'subscriptions/sub-1/items/item-1/alert-manager';
  const ref = { subscriptionId: 'sub-1', itemId: 'item-1' };
  let service: AlertManagerService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [{ provide: ENVIRONMENT, useValue: { billing: { urls: { restApi: api } } } }],
    });
    service = TestBed.inject(AlertManagerService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  const rule = {} as never;
  const calls: Array<[string, (s: AlertManagerService) => Observable<unknown>, string, string, unknown?]> = [
    ['overview', (s) => s.overview(ref, false), 'GET', `${api}/${item}`],
    ['admin overview', (s) => s.overview(ref, true), 'GET', `${api}/admin/billing/${item}`],
    ['datasets', (s) => s.datasets(ref, false), 'GET', `${api}/${item}/datasets`],
    ['create rule', (s) => s.saveRule(ref, null, rule, false), 'POST', `${api}/${item}/rules`, {}],
    ['change rule', (s) => s.saveRule(ref, 'r', rule, false), 'PUT', `${api}/${item}/rules/r`, {}],
    ['delete rule', (s) => s.deleteRule(ref, 'r', false), 'DELETE', `${api}/${item}/rules/r`],
    [
      'switch rule',
      (s) => s.setRuleEnabled(ref, 'r', false, false),
      'PUT',
      `${api}/${item}/rules/r/enabled`,
      { enabled: false },
    ],
    ['unmute', (s) => s.muteRule(ref, 'r', null, false), 'PUT', `${api}/${item}/rules/r/mute`, { minutes: null }],
    ['services', (s) => s.services(false, 'user-1'), 'GET', `${customer}/services`],
    ['admin services', (s) => s.services(true, 'user-1'), 'GET', `${admin}/services?userId=user-1`],
    [
      'incidents',
      (s) => s.incidents({ itemId: 'item-1', status: 'firing', limit: 25, offset: 50 }, false),
      'GET',
      `${customer}/incidents?limit=25&offset=50&itemId=item-1&status=firing`,
    ],
    ['channels', (s) => s.channels(true), 'GET', `${admin}/channels`],
    ['create channel', (s) => s.createChannel({}, false), 'POST', `${customer}/channels`, {}],
    ['change channel', (s) => s.updateChannel('c', {}, false), 'PUT', `${customer}/channels/c`, {}],
    ['delete channel', (s) => s.deleteChannel('c', false), 'DELETE', `${customer}/channels/c`],
    ['default channel', (s) => s.setDefaultChannel('c', false), 'POST', `${customer}/channels/c/default`],
    ['code', (s) => s.requestCode('c', false), 'POST', `${customer}/channels/c/code`],
    ['confirm', (s) => s.confirmChannel('c', '1', false), 'POST', `${customer}/channels/c/confirm`, { code: '1' }],
    ['secret', (s) => s.rotateSecret('c', false), 'POST', `${customer}/channels/c/secret`],
    ['test', (s) => s.testChannel('c', false), 'POST', `${customer}/channels/c/test`],
    ['presets', (s) => s.presets(true, 'user-1'), 'GET', `${admin}/presets?userId=user-1`],
    ['create preset', (s) => s.savePreset(null, rule, false), 'POST', `${customer}/presets`, {}],
    ['change preset', (s) => s.savePreset('p', rule, false), 'PUT', `${customer}/presets/p`, {}],
    ['delete preset', (s) => s.deletePreset('p', false, false), 'DELETE', `${customer}/presets/p?keepRules=false`],
    [
      'assign preset',
      (s) => s.assignPreset('p', ['item-1'], false),
      'POST',
      `${customer}/presets/p/services`,
      { itemIds: ['item-1'] },
    ],
    [
      'apply update',
      (s) => s.applyPresetUpdate('p', 'item-1', false),
      'POST',
      `${customer}/presets/p/services/item-1/update`,
    ],
    [
      'detach preset',
      (s) => s.detachPreset('p', 'item-1', true, false),
      'DELETE',
      `${customer}/presets/p/services/item-1?keepRules=true`,
    ],
  ];

  it.each(calls)('%s', (_name, call, method, url, body: unknown = undefined) => {
    call(service).subscribe();

    const request = http.expectOne((candidate) => candidate.urlWithParams === url);

    expect(request.request.method).toBe(method);

    if (body !== undefined) expect(request.request.body).toEqual(body);

    request.flush({});
  });
});
