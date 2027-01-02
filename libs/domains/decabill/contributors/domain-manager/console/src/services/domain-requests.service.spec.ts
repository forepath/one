import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { provideDomainManagerTesting } from '../testing/domain-manager.testing';
import type { DomainContactInput } from '../types/domain-manager.types';
import type { DomainChange, DomainRequest } from '../types/domain-requests.types';

import { DomainRequestsService } from './domain-requests.service';

describe('DomainRequestsService', () => {
  const mock = (...names: string[]): Record<string, jest.Mock> =>
    Object.fromEntries(names.map((name) => [name, jest.fn(() => of(name))]));
  const mocks: Record<string, Record<string, jest.Mock>> = {
    domains: mock('list', 'get', 'listOperations', 'update', 'resendVerification', 'revealAuthCode'),
    contacts: mock('list', 'save', 'delete', 'sendToRegistrars'),
    orders: mock('listPlans', 'getChoices', 'check', 'listConnectable'),
    host: mock('getProfile'),
  };
  const input = { firstName: 'Ada' } as DomainContactInput;
  let requests: DomainRequestsService;

  beforeEach(() => {
    jest.clearAllMocks();
    TestBed.configureTestingModule({ providers: provideDomainManagerTesting(mocks) });
    requests = TestBed.inject(DomainRequestsService);
  });

  it.each<[DomainRequest, string, string, unknown[]]>([
    [{ kind: 'domains', params: { limit: 5 }, adminMode: true }, 'domains', 'list', [{ limit: 5 }, true]],
    [
      { kind: 'domain', target: { kind: 'domain', id: 'd1' }, adminMode: false },
      'domains',
      'get',
      [{ kind: 'domain', id: 'd1' }, false],
    ],
    [{ kind: 'operations', domainId: 'd1', adminMode: true }, 'domains', 'listOperations', ['d1', true]],
    [{ kind: 'contacts', adminMode: false }, 'contacts', 'list', [false]],
    [{ kind: 'customerContacts' }, 'contacts', 'list', [true]],
    [{ kind: 'plans' }, 'orders', 'listPlans', []],
    [{ kind: 'profile' }, 'host', 'getProfile', []],
    [{ kind: 'orderChoices', plan: { id: 'p1' } }, 'orders', 'getChoices', [{ id: 'p1' }]],
    [{ kind: 'checks', planId: 'p1', names: ['a'], accountId: null }, 'orders', 'check', ['p1', ['a'], null]],
    [{ kind: 'connectable', accountId: 'a1' }, 'orders', 'listConnectable', ['a1']],
  ])('%#: loads %j', (request, service, method, args) => {
    requests.load(request).subscribe();
    expect(mocks[service][method]).toHaveBeenCalledWith(...args);
  });

  it.each<[DomainChange, string, string, unknown[]]>([
    [{ kind: 'resendVerification', domainId: 'd1', adminMode: true }, 'domains', 'resendVerification', ['d1', true]],
    [{ kind: 'revealAuthCode', domainId: 'd1', proof: {} }, 'domains', 'revealAuthCode', ['d1', {}]],
    [{ kind: 'saveContact', contactId: null, input }, 'contacts', 'save', [null, input]],
    [{ kind: 'deleteContact', contactId: 'c1' }, 'contacts', 'delete', ['c1']],
    [{ kind: 'sendContact', contactId: 'c1' }, 'contacts', 'sendToRegistrars', ['c1']],
  ])('%#: changes %j', (change, service, method, args) => {
    requests.change(change).subscribe();
    expect(mocks[service][method]).toHaveBeenCalledWith(...args);
  });

  it('passes changes of a domain on as they are', () => {
    const change = { kind: 'renew', domainId: 'd1', adminMode: true } as const;

    requests.change(change).subscribe();
    expect(mocks['domains']['update']).toHaveBeenCalledWith('d1', change, true);
  });
});
