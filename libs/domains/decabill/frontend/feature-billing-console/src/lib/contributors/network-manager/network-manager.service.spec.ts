import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';

import { NetworkManagerService } from './network-manager.service';
import type { NetworkChangeRequest } from './network-manager.types';

describe('NetworkManagerService', () => {
  let service: NetworkManagerService;
  let httpMock: HttpTestingController;
  const api = 'http://localhost:3200/api';
  const base = `${api}/subscriptions/sub-1/items/item-1/network-manager`;
  const adminBase = `${api}/admin/billing/subscriptions/sub-1/items/item-1/network-manager`;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [{ provide: ENVIRONMENT, useValue: { billing: { urls: { restApi: api } } } }],
    });
    service = TestBed.inject(NetworkManagerService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('loads the overview for customers and admins', () => {
    service.getOverview('sub-1', 'item-1').subscribe();
    httpMock.expectOne(base).flush({});
    service.getOverview('sub-1', 'item-1', true).subscribe();
    httpMock.expectOne(adminBase).flush({});
  });

  it('starts tooling installs', () => {
    service.installTooling('sub-1', 'item-1').subscribe();

    const req = httpMock.expectOne(`${base}/tooling/install`);

    expect(req.request.method).toBe('POST');
    req.flush({ started: true });
  });

  it.each<[NetworkChangeRequest, string, string, unknown]>([
    [
      { type: 'enableFirewall', ports: [{ port: 443, protocol: 'tcp' }] },
      'POST',
      '/firewall/enable',
      { ports: [{ port: 443, protocol: 'tcp' }] },
    ],
    [{ type: 'disableFirewall' }, 'POST', '/firewall/disable', {}],
    [
      { type: 'createRule', rule: { action: 'allow', protocol: 'tcp', port: '443' } },
      'POST',
      '/firewall/rules',
      { action: 'allow', protocol: 'tcp', port: '443' },
    ],
    [{ type: 'deleteRule', ruleId: 'r/1' }, 'DELETE', '/firewall/rules/r%2F1', null],
    [
      { type: 'addAddress', interface: 'eth0', address: '203.0.113.5' },
      'POST',
      '/addresses',
      { interface: 'eth0', address: '203.0.113.5' },
    ],
    [{ type: 'removeAddress', entryId: 'e1' }, 'DELETE', '/addresses/e1', null],
    [
      { type: 'addRoute', route: { destination: '10.0.0.0/8', gateway: '10.0.0.1' } },
      'POST',
      '/routes',
      { destination: '10.0.0.0/8', gateway: '10.0.0.1' },
    ],
    [{ type: 'removeRoute', entryId: 'e2' }, 'DELETE', '/routes/e2', null],
    [{ type: 'setForwarding', family: 'ipv4', enabled: true }, 'PUT', '/forwarding', { family: 'ipv4', enabled: true }],
    [
      { type: 'addMasquerade', interface: 'eth0', source: '10.0.0.0/16' },
      'POST',
      '/masquerades',
      { interface: 'eth0', source: '10.0.0.0/16' },
    ],
    [{ type: 'removeMasquerade', entryId: 'e3' }, 'DELETE', '/masquerades/e3', null],
    [
      { type: 'setLinkState', interface: 'enp7s0', state: 'down' },
      'PUT',
      '/interfaces/enp7s0/state',
      { state: 'down' },
    ],
    [
      { type: 'createBond', bond: { name: 'bond1', mode: 'active-backup', members: ['dummy0'] } },
      'POST',
      '/bonds',
      { name: 'bond1', mode: 'active-backup', members: ['dummy0'] },
    ],
    [
      {
        type: 'updateBond',
        entryId: 'b1',
        bond: {
          mode: '802.3ad',
          members: ['dummy0'],
          miimon: 100,
          primary: null,
          lacpRate: 'fast',
          xmitHashPolicy: '',
          mtu: null,
        },
      },
      'PATCH',
      '/bonds/b1',
      {
        mode: '802.3ad',
        members: ['dummy0'],
        miimon: 100,
        primary: null,
        lacpRate: 'fast',
        xmitHashPolicy: '',
        mtu: null,
      },
    ],
    [{ type: 'deleteBond', entryId: 'b1' }, 'DELETE', '/bonds/b1', null],
    [{ type: 'createVlan', vlan: { parent: 'bond1', vlanId: 10 } }, 'POST', '/vlans', { parent: 'bond1', vlanId: 10 }],
    [
      { type: 'updateVlan', entryId: 'v1', vlan: { vlanId: 11, mtu: 1400 } },
      'PATCH',
      '/vlans/v1',
      { vlanId: 11, mtu: 1400 },
    ],
    [{ type: 'deleteVlan', entryId: 'v1' }, 'DELETE', '/vlans/v1', null],
  ])('sends %o', (change, method, path, body) => {
    service.applyChange('sub-1', 'item-1', change).subscribe();

    const req = httpMock.expectOne(`${base}${path}`);

    expect(req.request.method).toBe(method);

    if (body !== null) expect(req.request.body).toEqual(body);

    req.flush({ changeId: 'c1', status: 'applied' });
  });
});
