import { TestBed } from '@angular/core/testing';

import { provideDnsManagerTesting } from '../testing/dns-manager.testing';
import type { DnsChange, DnsRequest } from '../types/dns-requests.types';

import { DnsRequestsService } from './dns-requests.service';

const service = { subscriptionId: 's', itemId: 'i' };
const grant = { kind: 'grant', ...service, grantId: 'g', adminMode: true } as const;
const domain = { kind: 'domain', domainId: 'z', adminMode: true } as const;
const input = { type: 'A', content: '192.0.2.1' };

describe('DnsRequestsService', () => {
  const calls: unknown[][] = [];
  const recorder = (name: string): Record<string, jest.Mock> =>
    new Proxy(
      {},
      {
        get:
          (_, method) =>
          (...args: unknown[]) =>
            calls.push([`${name}.${String(method)}`, ...args]),
      },
    );
  let requests: DnsRequestsService;

  beforeEach(() => {
    calls.length = 0;
    TestBed.configureTestingModule({
      providers: provideDnsManagerTesting({
        manager: recorder('manager'),
        domains: recorder('domains'),
        host: recorder('host'),
      }),
    });
    requests = TestBed.inject(DnsRequestsService);
  });

  it.each<[DnsRequest, unknown[]]>([
    [{ kind: 'overview', service, adminMode: true }, ['manager.overview', 's', 'i', true]],
    [{ kind: 'domains' }, ['domains.list']],
    [{ kind: 'domain', domainId: 'z', adminMode: false }, ['domains.get', 'z']],
    [{ kind: 'domain', domainId: 'z', adminMode: true }, ['domains.getAsAdmin', 'z']],
    [{ kind: 'records', target: grant }, ['manager.listRecords', 's', 'i', 'g', true]],
    [{ kind: 'records', target: domain }, ['domains.listRecords', 'z', true]],
    [{ kind: 'assignable', domainId: 'z', adminMode: true }, ['domains.assignableServices', 'z', true]],
    [{ kind: 'accounts' }, ['host.listAccounts']],
    [{ kind: 'accountZones', accountId: 'a' }, ['host.listAccountZones', 'a']],
    [{ kind: 'zones' }, ['host.listZones']],
  ])('loads %j', (request, call) => {
    requests.load(request);
    expect(calls).toEqual([call]);
  });

  it.each<[DnsChange, unknown[]]>([
    [
      { kind: 'claimSubdomain', service, zoneId: 'z', label: 'l' },
      ['manager.claimSubdomain', 's', 'i', { zoneId: 'z', label: 'l' }],
    ],
    [{ kind: 'suggestSubdomain', service, zoneId: 'z' }, ['manager.suggestSubdomain', 's', 'i', 'z']],
    [
      { kind: 'addZone', service, name: 'n', dnsAccountId: 'a', adminMode: true },
      ['manager.addCustomerZone', 's', 'i', { name: 'n', dnsAccountId: 'a' }, true],
    ],
    [
      { kind: 'createGrant', service, zoneId: 'z', label: null, access: 'read' },
      ['manager.createGrant', 's', 'i', { zoneId: 'z', label: null, access: 'read' }],
    ],
    [
      { kind: 'updateGrantAccess', service, grantId: 'g', access: 'read' },
      ['manager.updateGrantAccess', 's', 'i', 'g', 'read'],
    ],
    [{ kind: 'removeGrant', service, grantId: 'g', adminMode: true }, ['manager.removeGrant', 's', 'i', 'g', true]],
    [{ kind: 'assignDomain', domainId: 'z', service, adminMode: true }, ['domains.assign', 'z', service, true]],
    [{ kind: 'unassignDomain', domainId: 'z', grantId: 'g', adminMode: true }, ['domains.unassign', 'z', 'g', true]],
    [{ kind: 'createDomain', name: 'n', dnsAccountId: null }, ['domains.create', 'n', null]],
    [{ kind: 'verifyDomain', domainId: 'z', adminMode: false }, ['domains.verify', 'z']],
    [{ kind: 'verifyDomain', domainId: 'z', adminMode: true }, ['host.verifyZone', 'z']],
    [{ kind: 'deleteDomain', domainId: 'z' }, ['domains.delete', 'z']],
    [{ kind: 'createRecord', target: grant, input }, ['manager.createRecord', 's', 'i', 'g', input, true]],
    [
      { kind: 'updateRecord', target: grant, recordId: 'r', input },
      ['manager.updateRecord', 's', 'i', 'g', 'r', input, true],
    ],
    [{ kind: 'deleteRecord', target: grant, recordId: 'r' }, ['manager.deleteRecord', 's', 'i', 'g', 'r', true]],
    [{ kind: 'createRecord', target: domain, input }, ['domains.createRecord', 'z', input, true]],
    [{ kind: 'updateRecord', target: domain, recordId: 'r', input }, ['domains.updateRecord', 'z', 'r', input, true]],
    [{ kind: 'deleteRecord', target: domain, recordId: 'r' }, ['domains.deleteRecord', 'z', 'r', true]],
  ])('sends %j', (change, call) => {
    requests.change(change);
    expect(calls).toEqual([call]);
  });
});
