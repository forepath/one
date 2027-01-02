import type { EnvironmentProviders, Provider } from '@angular/core';
import type { ComponentFixture } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import {
  COUNTRIES,
  SECOND_FACTOR,
  type SecondFactorApi,
  type SecondFactorChallenge,
} from '@forepath/decabill/frontend/util-contributor-host';
import { CLIPBOARD, NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';
import { provideEffects } from '@ngrx/effects';
import { provideStore } from '@ngrx/store';

import { DOMAIN_MANAGER_STATE } from '../constants/domain-manager-state.constants';
import { DomainContactsService } from '../services/domain-contacts.service';
import { DomainHostService } from '../services/domain-host.service';
import { DomainOrdersService } from '../services/domain-orders.service';
import { RegisteredDomainsService } from '../services/registered-domains.service';
import type { DomainContact, DomainTld, RegisteredDomain } from '../types/domain-manager.types';

type Mocks = Record<string, jest.Mock>;

export const CAPABILITIES: RegisteredDomain['capabilities'] = {
  contacts: true,
  nameservers: true,
  dnssec: true,
  transferLock: true,
  privacy: true,
  authCode: true,
  autoRenewControl: true,
  retry: false,
  renew: true,
  resendVerification: false,
};

export const DOMAIN: RegisteredDomain = {
  id: 'd1',
  userId: 'u1',
  subscriptionId: 's1',
  subscriptionItemId: 'i1',
  name: 'example.com',
  displayName: 'example.com',
  tld: 'com',
  action: 'register',
  status: 'active',
  errorCode: null,
  registrar: { id: 'opensrs', name: 'OpenSRS' },
  ownAccount: false,
  expiresAt: '2027-12-30T00:00:00.000Z',
  renewsAt: '2027-12-16T00:00:00.000Z',
  contractEndedAt: null,
  suspended: false,
  nameserverMode: 'zone',
  nameservers: ['ns1.x.example', 'ns2.x.example'],
  zone: { id: 'z1', state: 'ready', nameservers: ['ns1.x.example', 'ns2.x.example'] },
  transferLock: true,
  privacy: true,
  dnssec: { enabled: false, dsRecords: [] },
  contacts: { owner: 'c1', admin: null, tech: null, billing: null },
  ownerVerificationPending: false,
  capabilities: CAPABILITIES,
  lastSyncedAt: null,
  createdAt: '2026-12-30T00:00:00.000Z',
};

export const CONTACT: DomainContact = {
  id: 'c1',
  userId: 'u1',
  label: 'Demo',
  type: 'person',
  organization: null,
  firstName: 'Ada',
  lastName: 'Example',
  street: 'Street 1',
  postalCode: '12345',
  city: 'Berlin',
  state: null,
  countryCode: 'DE',
  phone: '+4930123456',
  email: 'ada@example.com',
  extra: {},
  domainCount: 0,
  createdAt: '2026-12-30T00:00:00.000Z',
};

export const TLD: DomainTld = {
  tld: 'com',
  registrars: [
    {
      id: 'opensrs',
      name: 'OpenSRS',
      capabilities: {
        register: true,
        transferIn: true,
        contacts: true,
        nameservers: true,
        dnssec: true,
        transferLock: true,
        privacy: true,
        authCode: true,
        autoRenewControl: true,
        renewal: 'explicit',
      },
      contactFields: [],
    },
  ],
};

/** A failure with a `challenge` asks for a second factor. A test that shows the prompt brings its own component. */
export const SECOND_FACTOR_STUB: SecondFactorApi = {
  component: class {},
  readChallenge: (error) => (error as { challenge?: SecondFactorChallenge }).challenge ?? null,
  isCodeComplete: (_method, code) => code.length === 6,
  normalizeCode: (_method, code) => code.toUpperCase(),
};

export const createNotify = (): Record<'success' | 'info' | 'warning' | 'error', jest.Mock> => ({
  success: jest.fn(),
  info: jest.fn(),
  warning: jest.fn(),
  error: jest.fn(),
});

/** The real state of the add-on. Only the requests to the server and the services of the console are replaced. */
export function provideDomainManagerTesting(
  mocks: {
    domains?: Mocks;
    contacts?: Mocks;
    orders?: Mocks;
    host?: Mocks;
    notify?: object;
    clipboard?: object;
    secondFactor?: Partial<SecondFactorApi>;
  } = {},
): (Provider | EnvironmentProviders)[] {
  return [
    provideRouter([]),
    provideStore(),
    provideEffects(),
    ...DOMAIN_MANAGER_STATE,
    { provide: RegisteredDomainsService, useValue: mocks.domains ?? {} },
    { provide: DomainContactsService, useValue: mocks.contacts ?? {} },
    { provide: DomainOrdersService, useValue: mocks.orders ?? {} },
    { provide: DomainHostService, useValue: mocks.host ?? {} },
    { provide: NOTIFY, useValue: mocks.notify ?? createNotify() },
    { provide: CLIPBOARD, useValue: mocks.clipboard ?? { copy: jest.fn() } },
    { provide: COUNTRIES, useValue: [{ code: 'DE', name: 'Germany' }] },
    { provide: SECOND_FACTOR, useValue: { ...SECOND_FACTOR_STUB, ...mocks.secondFactor } },
  ];
}

export const findByTestId = (fixture: ComponentFixture<unknown>, id: string): HTMLElement | null =>
  (fixture.nativeElement as HTMLElement).querySelector(`[data-testid="${id}"]`);
