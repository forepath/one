import type { Provider, EnvironmentProviders } from '@angular/core';
import type { ComponentFixture } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { CLIPBOARD, NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';
import { provideEffects } from '@ngrx/effects';
import { provideStore } from '@ngrx/store';

import { DNS_MANAGER_STATE } from '../constants/dns-manager-state.constants';
import { DnsDomainsService } from '../services/dns-domains.service';
import { DnsHostService } from '../services/dns-host.service';
import { DnsManagerService } from '../services/dns-manager.service';
import type { DnsDomain, DnsDomainDetail, DnsDomainService } from '../types/dns-domains.types';
import type { DnsRecord } from '../types/dns-manager.types';

type Mocks = Record<string, jest.Mock>;

export const DOMAIN: DnsDomain = {
  id: 'z1',
  type: 'own',
  name: 'shop.example',
  parentZone: null,
  dnsAccount: null,
  status: 'active',
  nameservers: [],
  services: [],
  writable: true,
  readOnlyReason: null,
  assignable: true,
  deletable: true,
  createdBy: 'customer',
  createdAt: '2026-12-01T00:00:00.000Z',
  lastVerifiedAt: null,
  removalAt: null,
};

export const DOMAIN_DETAIL: DnsDomainDetail = {
  ...DOMAIN,
  nameservers: ['ns1.example'],
  capabilities: { recordTypes: ['A', 'NS'], proxied: false },
  recordQuota: 50,
};

export const SERVICE: DnsDomainService = {
  grantId: 'g1',
  subscriptionId: 's1',
  itemId: 'i1',
  name: 'Server',
  subscriptionNumber: 'SUB-1',
  access: 'write',
  suspended: false,
  removable: true,
};

export const RECORD: DnsRecord = {
  id: 'r1',
  type: 'A',
  name: 'www.shop.example',
  relativeName: 'www',
  content: '192.0.2.1',
  ttl: 300,
  priority: null,
  proxied: null,
  protected: false,
  owner: null,
};

export const createNotify = (): Record<'success' | 'info' | 'warning' | 'error', jest.Mock> => ({
  success: jest.fn(),
  info: jest.fn(),
  warning: jest.fn(),
  error: jest.fn(),
});

/** The real state of the add-on. Only the requests to the server are replaced. */
export function provideDnsManagerTesting(mocks: {
  manager?: Mocks;
  domains?: Mocks;
  host?: Mocks;
  notify?: object;
  clipboard?: object;
}): (Provider | EnvironmentProviders)[] {
  return [
    provideRouter([]),
    provideStore(),
    provideEffects(),
    ...DNS_MANAGER_STATE,
    { provide: DnsManagerService, useValue: mocks.manager ?? {} },
    { provide: DnsDomainsService, useValue: mocks.domains ?? {} },
    { provide: DnsHostService, useValue: mocks.host ?? {} },
    { provide: NOTIFY, useValue: mocks.notify ?? createNotify() },
    { provide: CLIPBOARD, useValue: mocks.clipboard ?? { copy: jest.fn() } },
  ];
}

export const findByTestId = (fixture: ComponentFixture<unknown>, id: string): HTMLElement | null =>
  (fixture.nativeElement as HTMLElement).querySelector(`[data-testid="${id}"]`);
