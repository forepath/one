import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_URL } from '@forepath/shared/frontend/util-contributor-ui';
import { type Observable, tap } from 'rxjs';

import { ContainerSwarmsService } from './container-swarms.service';

const API = 'http://localhost:3200/api';
const CUSTOMER = `${API}/contributor/addon/container-manager/swarms`;
const ADMIN = `${API}/admin/billing/contributor/addon/container-manager/swarms`;

describe('ContainerSwarmsService', () => {
  let service: ContainerSwarmsService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [ContainerSwarmsService, { provide: API_URL, useValue: API }],
    });
    service = TestBed.inject(ContainerSwarmsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  function sent(request: Observable<unknown>, response: unknown = {}) {
    request.subscribe();

    const call = http.expectOne(() => true);

    call.flush(response as object);

    return { method: call.request.method, url: call.request.urlWithParams, body: call.request.body };
  }

  it('finds the address of an owner', () => {
    const seen: Array<string | null> = [];
    const call = (answer: object | null) =>
      sent(service.findOwnerEmail('user/1').pipe(tap((email) => seen.push(email))), answer as object);

    expect(call({ email: 'customer@example.com' })).toMatchObject({ method: 'GET', url: `${API}/users/user%2F1` });
    call({});
    expect(seen).toEqual(['customer@example.com', null]);
  });

  it('talks to the customer and the admin endpoints', () => {
    expect(sent(service.list(false)).url).toBe(`${CUSTOMER}?limit=200`);
    expect(sent(service.list(true, 'user-1')).url).toBe(`${ADMIN}?limit=200&userId=user-1`);
    expect(sent(service.options(true, 'user-1')).url).toBe(`${ADMIN}/options?userId=user-1`);
    // Customers never choose an owner.
    expect(sent(service.options(false, 'user-1')).url).toBe(`${CUSTOMER}/options`);
    expect(sent(service.get('a/b', false)).url).toBe(`${CUSTOMER}/a%2Fb`);
    expect(sent(service.ofService('sub-1', 'item-1', true)).url).toBe(
      `${API}/admin/billing/subscriptions/sub-1/items/item-1/container-manager/swarm`,
    );
  });

  it('creates, edits, retries and dissolves swarms', () => {
    const input = { name: 'production', networkId: 'net-1' };

    expect(sent(service.create(input, false))).toEqual({ method: 'POST', url: CUSTOMER, body: input });
    expect(sent(service.update('s', { name: 'x', description: '' }, false)).method).toBe('PATCH');
    expect(sent(service.retry('s', false)).url).toBe(`${CUSTOMER}/s/retry`);
    expect(sent(service.dissolve('s', true, false))).toMatchObject({
      method: 'DELETE',
      url: `${CUSTOMER}/s?force=true`,
    });
    expect(sent(service.dissolve('s', false, false, 'token')).url).toBe(`${CUSTOMER}/s?force=false&confirm=token`);
    expect(sent(service.history('s', false)).url).toBe(`${CUSTOMER}/s/history`);
  });

  it('asks for a recovery and starts it', () => {
    expect(sent(service.recovery('s1', false))).toMatchObject({ method: 'GET', url: `${CUSTOMER}/s1/recovery` });
    expect(sent(service.recover('s1', 'n1', 'c1', true))).toEqual({
      method: 'POST',
      url: `${ADMIN}/s1/recovery`,
      body: { nodeId: 'n1', confirm: 'c1' },
    });
  });

  it('says that a former manager is taken off on purpose', () => {
    expect(sent(service.nodeAction('s1', 'n1', 'removeFormer', false))).toMatchObject({
      method: 'DELETE',
      url: `${CUSTOMER}/s1/nodes/n1?force=true&formerManager=true`,
    });
  });

  it('maps the actions of a server', () => {
    const url = `${CUSTOMER}/s/nodes/n`;

    expect(sent(service.nodeAction('s', 'n', 'promote', false))).toEqual({
      method: 'PATCH',
      url,
      body: { role: 'manager' },
    });
    expect(sent(service.nodeAction('s', 'n', 'demote', false)).body).toEqual({ role: 'worker' });
    expect(sent(service.nodeAction('s', 'n', 'drain', false)).body).toEqual({ availability: 'drain' });
    expect(sent(service.nodeAction('s', 'n', 'activate', false)).body).toEqual({ availability: 'active' });
    expect(sent(service.nodeAction('s', 'n', 'leave', false)).url).toBe(`${url}?force=false`);
    expect(sent(service.nodeAction('s', 'n', 'remove', false)).url).toBe(`${url}?force=true`);
    expect(sent(service.nodeAction('s', 'n', 'drain', false, 'token')).body).toEqual({
      availability: 'drain',
      confirm: 'token',
    });
    expect(sent(service.nodeAction('s', 'n', 'leave', false, 'token')).url).toBe(`${url}?force=false&confirm=token`);
    expect(sent(service.addNodes('s', [], false))).toMatchObject({ method: 'POST', body: { nodes: [] } });
  });

  it('looks at the volumes and decides about them', () => {
    const preview = { name: 'shop', composeYaml: 'services: {}', env: '' };
    const decision = {
      action: 'start_empty' as const,
      question: { state: 'missing' as const, reason: 'folder_empty' as const, itemIds: ['item-1'] },
    };
    const move = { itemId: 'item-2', data: 'restored' as const };

    expect(sent(service.previewStack('s', preview, false))).toEqual({
      method: 'POST',
      url: `${CUSTOMER}/s/stacks/preview`,
      body: preview,
    });
    expect(sent(service.volumes('s', false)).url).toBe(`${CUSTOMER}/s/volumes`);
    expect(sent(service.decideVolume('s', 'v', decision, false))).toEqual({
      method: 'POST',
      url: `${CUSTOMER}/s/volumes/v/decision`,
      body: decision,
    });
    expect(sent(service.deleteVolume('s', 'v', true))).toMatchObject({ method: 'DELETE', url: `${ADMIN}/s/volumes/v` });
    expect(sent(service.deleteVolume('s', 'v', false, 'token')).url).toBe(`${CUSTOMER}/s/volumes/v?confirm=token`);
    expect(sent(service.moveVolume('s', 'v', move, false))).toEqual({
      method: 'POST',
      url: `${CUSTOMER}/s/volumes/v/move`,
      body: move,
    });
  });

  it('manages stacks', () => {
    const url = `${CUSTOMER}/s/stacks/t`;
    const files = { composeYaml: 'services: {}', env: '' };

    expect(sent(service.getStack('s', 't', false)).url).toBe(url);
    expect(sent(service.createStack('s', { ...files, name: 'shop' }, false)).url).toBe(`${CUSTOMER}/s/stacks`);
    expect(sent(service.updateStack('s', 't', files, false))).toEqual({ method: 'PUT', url, body: files });
    expect(sent(service.updateStackLimits('s', 't', {}, false))).toEqual({
      method: 'PUT',
      url: `${url}/limits`,
      body: { services: {} },
    });
    expect(sent(service.redeployStack('s', 't', false)).url).toBe(`${url}/redeploy`);
    expect(sent(service.removeStack('s', 't', false)).method).toBe('DELETE');
  });

  it('manages services', () => {
    const url = `${CUSTOMER}/s/services/v`;
    let lines: string[] = [];

    expect(sent(service.services('s', false)).url).toBe(`${CUSTOMER}/s/services`);
    expect(sent(service.scale('s', 'v', 3, false))).toEqual({
      method: 'POST',
      url: `${url}/scale`,
      body: { replicas: 3 },
    });
    expect(sent(service.restart('s', 'v', false)).url).toBe(`${url}/restart`);
    service.logs('s', 'v', false).subscribe((result) => (lines = result));
    http.expectOne(`${url}/logs`).flush({ lines: ['ready'] });
    expect(lines).toEqual(['ready']);
  });
});
