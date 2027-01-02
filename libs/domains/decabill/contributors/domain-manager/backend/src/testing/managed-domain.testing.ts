import type { DomainRegistrarApi } from '@forepath/decabill/backend/util-contributor-host';

import { DAY_MS } from '../constants/domain-manager.constants';
import type { DomainEntity } from '../entities/domain.entity';
import { DomainChangesService } from '../services/domain-changes.service';
import { DomainViewsService } from '../services/domain-views.service';
import { DomainsService } from '../services/domains.service';

const ALL = {
  contacts: true,
  nameservers: true,
  dnssec: true,
  transferLock: true,
  privacy: true,
  authCode: true,
  autoRenewControl: true,
};

export const DS = { keyTag: 1, algorithm: 13, digestType: 2, digest: 'AB' };

interface ManagedDomain {
  overview: DomainsService;
  changes: DomainChangesService;
  domain: DomainEntity;
  api: jest.Mocked<Required<DomainRegistrarApi>>;
  /** What was changed at the registrar, in this order. */
  calls: string[];
  domains: Record<'lock' | 'unlock' | 'update' | 'reopen' | 'list' | 'count', jest.Mock>;
  operations: { listByDomain: jest.Mock };
  contactRows: { count: jest.Mock };
  tlds: { domainPlans: jest.Mock };
  item: { suspendedAt: Date | null };
  contract: { endsAt: Date | null };
  lifecycle: { run: jest.Mock };
  renewals: { renew: jest.Mock };
  events: { record: jest.Mock };
  dns: { dnssec: jest.Mock };
  assertConfirmed: jest.Mock;
  core: { report: jest.Mock };
}

/** One active domain of the customer `u1` with the real services around it. */
export function createManagedDomain(more: Partial<DomainEntity> = {}, capabilities: object = {}): ManagedDomain {
  const domain = {
    id: 'd1',
    tenantId: 'default',
    userId: 'u1',
    subscriptionId: 's1',
    subscriptionItemId: 'i1',
    name: 'example.com',
    tld: 'com',
    providerId: 'opensrs',
    customerCloudAccountId: null,
    action: 'register',
    status: 'active',
    errorCode: null,
    activatedAt: new Date(),
    expiresAt: new Date(Date.now() + 60 * DAY_MS),
    contractEndedAt: null,
    ownerContactId: 'c1',
    nameserverMode: 'zone',
    nameservers: ['ns1.x.example', 'ns2.x.example'],
    zoneState: 'ready',
    dnsZoneId: 'z1',
    dsRecords: [],
    ownerVerificationPending: false,
    createdAt: new Date(),
    ...more,
  } as DomainEntity;
  const calls: string[] = [];
  const track = (name: string): jest.Mock => jest.fn(async () => void calls.push(name));
  const api = {
    setNameservers: track('nameservers'),
    setLock: track('lock'),
    setPrivacy: track('privacy'),
    setContacts: track('contacts'),
    setDsRecords: track('ds'),
    setAutoRenew: track('autoRenew'),
    renew: jest.fn(),
    getAuthCode: jest.fn(async () => 'code-123'),
  } as unknown as jest.Mocked<Required<DomainRegistrarApi>>;
  const domains = {
    getOwned: jest.fn(async (_id: string, userId: string) => {
      if (userId !== domain.userId) throw new Error('not found');

      return domain;
    }),
    getById: jest.fn(async () => domain),
    update: jest.fn(async (_domain: DomainEntity, columns: object) => Object.assign(domain, columns)),
    reopen: jest.fn(async (_domain: DomainEntity, columns: object) => {
      if (domain.status !== 'failed') return false;

      Object.assign(domain, columns, { status: 'ordered' });

      return true;
    }),
    lock: jest.fn(async () => true),
    unlock: jest.fn(async () => undefined),
    list: jest.fn(async () => ({ items: [domain], total: 1 })),
    findBySubscription: jest.fn(async (id: string) => (id === domain.subscriptionId ? domain : null)),
    count: jest.fn(async () => 1),
  };
  const item = { suspendedAt: null as Date | null };
  const contract = { running: true, endsAt: null as Date | null, suspended: false, unconfirmed: false };
  const lifecycle = { run: jest.fn(async () => undefined) };
  const events = { record: jest.fn(async () => undefined) };
  const dns = {
    supportsDnssec: jest.fn(async () => true),
    dnssec: jest.fn(async (): Promise<{ ds: object | null }> => ({ ds: DS })),
  };
  const zone = { id: 'z1', nameservers: ['ns1.dns.example', 'ns2.dns.example'] };
  const users = { findByIdForTenant: jest.fn(async () => ({ email: 'ada@example.com' })) };
  const assertConfirmed = jest.fn(async (): Promise<void> => undefined);
  const contacts = { assertUsable: jest.fn(), forRegistrar: jest.fn(async () => ({ owner: {} })) };
  const core = { report: jest.fn() };
  const registrars = {
    api: () => api,
    ids: () => ['opensrs'],
    access: async () => ({ api, credentials: {} }),
    displayName: () => 'OpenSRS',
  };
  const tlds = {
    offerFor: async () => ({ capabilities: { ...ALL, ...capabilities }, contactFields: [] }),
    domainPlans: jest.fn(async (): Promise<object[]> => []),
  };
  const zones = { find: async () => zone, createZone: async () => zone };
  const operations = { listByDomain: jest.fn(async (): Promise<object[]> => []) };
  const contactRows = { count: jest.fn(async () => 0) };
  const contracts = { contractOf: jest.fn(async () => contract) };
  const renewals = { renew: jest.fn(async () => true) };
  const views = new DomainViewsService(
    registrars as never,
    tlds as never,
    zones as never,
    contracts as never,
    users as never,
    { renewalLeadDays: 14, minBalance: 0, outboundAddresses: undefined },
  );
  const overview = new DomainsService(
    domains as never,
    operations as never,
    contactRows as never,
    tlds as never,
    views,
    lifecycle as never,
  );
  const changes = new DomainChangesService(
    overview,
    views,
    domains as never,
    contacts as never,
    registrars as never,
    zones as never,
    contracts as never,
    renewals as never,
    lifecycle as never,
    events as never,
    dns as never,
    core as never,
    { findByIdWithRelations: async () => item } as never,
    { assertConfirmed } as never,
  );

  return {
    overview,
    changes,
    domain,
    api,
    calls,
    domains,
    operations,
    contactRows,
    tlds,
    item,
    contract,
    lifecycle,
    renewals,
    events,
    dns,
    assertConfirmed,
    core,
  };
}
