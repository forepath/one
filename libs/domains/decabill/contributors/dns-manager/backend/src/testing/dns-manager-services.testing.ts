import {
  type DnsZoneGrantRecord,
  type DnsZoneRecord,
  SubscriptionStatus,
} from '@forepath/decabill/backend/util-contributor-host';

import { DNS_MANAGER_MODULE_KEY } from '../constants/dns-manager.constants';
import { DnsAccessService } from '../services/dns-access.service';
import { DnsAssignmentsService } from '../services/dns-assignments.service';
import { DnsEventsService } from '../services/dns-events.service';
import { DnsGrantsService } from '../services/dns-grants.service';
import { DnsManagerService } from '../services/dns-manager.service';
import { DnsOwnDomainsService } from '../services/dns-own-domains.service';
import { DnsOwnedRecordsService } from '../services/dns-owned-records.service';
import { DnsRecordCleanupService } from '../services/dns-record-cleanup.service';
import { DnsRecordsService } from '../services/dns-records.service';
import { DnsSubdomainsService } from '../services/dns-subdomains.service';

interface DnsTestSubscription {
  id: string;
  userId: string;
  planId: string;
  status: SubscriptionStatus;
}

type Mocks = Record<string, jest.Mock>;

export interface DnsTestServices {
  subscription: DnsTestSubscription;
  moduleRow: Record<string, unknown>;
  provider: Mocks;
  grants: Mocks;
  zones: Mocks;
  planZones: Mocks;
  reserved: Mocks;
  holds: Mocks;
  zonesService: Mocks;
  publish: jest.Mock;
  items: Mocks;
  owned: Mocks;
  accounts: Mocks;
  cleanups: Mocks;
  access: DnsAccessService;
  records: DnsRecordsService;
  cleanup: DnsRecordCleanupService;
  subdomains: DnsSubdomainsService;
  assignments: DnsAssignmentsService;
  grantsService: DnsGrantsService;
  ownedRecords: DnsOwnedRecordsService;
  service: DnsManagerService;
}

export const CUSTOMER = { userId: 'user-1' };

/** Typed access to a mock of a mock map (no non-null assertions). */
export function mockOf(map: Record<string, jest.Mock>, key: string): jest.Mock {
  const fn = map[key];

  if (!fn) {
    throw new Error(`Missing mock ${key}`);
  }

  return fn;
}

export const ZONE_REF = '0123456789abcdef0123456789abcdef';

export function platformZone(overrides: Partial<DnsZoneRecord> = {}): DnsZoneRecord {
  return {
    id: 'zone-1',
    tenantId: 'default',
    name: 'spirde.com',
    kind: 'platform',
    providerType: 'cloudflare',
    providerZoneRef: ZONE_REF,
    status: 'active',
    nameservers: [],
    isServiceHostnameZone: true,
    allowCustomerSubdomains: true,
    ownerUserId: null,
    createdAtProvider: false,
    customerDnsAccountId: null,
    createdBy: 'admin',
    activatedAt: null,
    expiryWarnedAt: null,
    description: null,
    lastVerifiedAt: null,
    createdAt: new Date(),
    ...overrides,
  };
}

export function grant(overrides: Partial<DnsZoneGrantRecord> = {}): DnsZoneGrantRecord {
  return {
    id: 'grant-1',
    tenantId: 'default',
    subscriptionId: 'sub-1',
    zoneId: 'zone-1',
    zone: platformZone(),
    scope: 'subdomain',
    label: 'acme',
    access: 'write',
    origin: 'custom',
    createdAt: new Date(),
    ...overrides,
  };
}

/** The services of a tab with a fake host and a fake provider: one active service with a subdomain. */
export function createDnsTestServices(): DnsTestServices {
  const subscription: DnsTestSubscription = {
    id: 'sub-1',
    userId: 'user-1',
    planId: 'plan-1',
    status: SubscriptionStatus.ACTIVE,
  };
  const moduleRow: Record<string, unknown> = {
    status: 'active',
    addon: { implementationType: 'module', moduleKey: DNS_MANAGER_MODULE_KEY, configDefaultValues: {} },
    configSnapshot: { DNS_RECORD_QUOTA: '999' },
  };
  const provider: Mocks = {
    getDisplayName: jest.fn().mockReturnValue('Cloudflare'),
    getCapabilities: jest.fn().mockReturnValue({
      recordTypes: ['A', 'AAAA', 'CNAME', 'TXT', 'MX', 'SRV', 'CAA', 'NS'],
      zoneCreation: true,
      proxied: true,
    }),
    getType: jest.fn().mockReturnValue('cloudflare'),
    isConfigured: jest.fn().mockReturnValue(true),
    listRecords: jest.fn().mockResolvedValue([]),
    getRecord: jest.fn(),
    createRecord: jest.fn(async (_ref, input) => ({ id: 'rec-new', ...input })),
    updateRecord: jest.fn(async (_ref, id, input) => ({ id, ...input })),
    deleteRecord: jest.fn().mockResolvedValue(undefined),
    findZoneByName: jest.fn().mockResolvedValue(null),
  };
  const grants: Mocks = {
    findBySubscriptionId: jest.fn().mockResolvedValue([grant()]),
    findByIdAndSubscriptionId: jest.fn().mockResolvedValue(grant()),
    findByIdAndSubscriptionIdOrThrow: jest.fn().mockResolvedValue(grant()),
    findByZoneId: jest.fn().mockResolvedValue([]),
    findByZoneIdWithSubscription: jest.fn().mockResolvedValue([]),
    existsByZoneAndSubscription: jest.fn().mockResolvedValue(false),
    existsByZoneAndLabel: jest.fn().mockResolvedValue(false),
    countBySubscriptionAndScope: jest.fn().mockResolvedValue(0),
    create: jest.fn(async (data) => ({ id: 'grant-new', createdAt: new Date(), ...data })),
    save: jest.fn(async (g) => g),
    delete: jest.fn().mockResolvedValue(undefined),
  };
  const zones: Mocks = {
    findAll: jest.fn().mockResolvedValue([platformZone()]),
    findById: jest.fn().mockResolvedValue(platformZone()),
    findByIdOrThrow: jest.fn().mockResolvedValue(platformZone()),
    delete: jest.fn(),
    findByOwner: jest.fn().mockResolvedValue([]),
    countByOwner: jest.fn().mockResolvedValue(0),
  };
  const planZones: Mocks = {
    findByPlanId: jest.fn().mockResolvedValue([]),
    findByPlanAndZone: jest.fn().mockResolvedValue(null),
  };
  const reserved: Mocks = { existsByHostname: jest.fn().mockResolvedValue(false) };
  const holds: Mocks = {
    findActive: jest.fn().mockResolvedValue(null),
    replace: jest.fn(async (data) => data),
    release: jest.fn(),
  };
  const zonesService: Mocks = {
    requireConfiguredProvider: jest.fn().mockReturnValue(provider),
    providerForZone: jest.fn().mockResolvedValue(provider),
    requireProviderOrNull: jest.fn().mockReturnValue(provider),
    defaultProviderType: jest.fn().mockReturnValue('cloudflare'),
    create: jest.fn(async (input) =>
      platformZone({
        id: 'zone-c',
        kind: 'customer',
        name: input.name,
        isServiceHostnameZone: false,
        allowCustomerSubdomains: false,
        createdAtProvider: true,
      }),
    ),
    deleteAtProvider: jest.fn(),
  };
  const items: Mocks = {
    findByIdAndSubscriptionId: jest.fn().mockResolvedValue({ id: 'item-1', suspendedAt: null }),
    hasSuspendedItem: jest.fn().mockResolvedValue(false),
    findLiveProvisionedWithActiveModule: jest.fn().mockResolvedValue([]),
  };
  const owned: Mocks = {
    listByZone: jest.fn().mockResolvedValue([]),
    findByZoneAndRecord: jest.fn().mockResolvedValue(null),
    listOwned: jest.fn().mockResolvedValue([]),
    listByGrant: jest.fn().mockResolvedValue([]),
    listOwnedByItem: jest.fn().mockResolvedValue([]),
    create: jest.fn(async (data) => ({ id: 'own-1', createdAt: new Date(), ...data })),
    delete: jest.fn(),
    deleteOwnedByItem: jest.fn(),
  };
  const accounts: Mocks = {
    modeOfPlan: jest.fn().mockResolvedValue('prohibited'),
    requireUsable: jest.fn().mockResolvedValue({ id: 'acc-1', providerType: 'cloudflare', userId: 'user-1' }),
    isAvailable: jest.fn().mockResolvedValue(true),
  };
  const cleanups: Mocks = { add: jest.fn(), deleteByRecord: jest.fn() };
  const registry = {
    has: jest.fn().mockReturnValue(true),
    get: jest.fn((key: string) => (key === 'application-store' ? { displayName: 'Application Store' } : undefined)),
  };
  const publish = jest.fn();
  const events = new DnsEventsService({ publish });
  const access = new DnsAccessService(
    { findByIdOrThrow: jest.fn().mockResolvedValue(subscription) } as never,
    items as never,
    { findActiveBySubscriptionId: jest.fn().mockResolvedValue([moduleRow]) } as never,
    registry as never,
    grants as never,
    zonesService as never,
  );
  const records = new DnsRecordsService(registry as never, events, owned as never, cleanups as never);
  const cleanup = new DnsRecordCleanupService(zonesService as never, cleanups as never);
  const ownDomains = new DnsOwnDomainsService(
    zones as never,
    planZones as never,
    {} as never,
    items as never,
    {} as never,
    {} as never,
    zonesService as never,
    events,
    accounts as never,
    { maxDomainsPerCustomer: 10, pendingDomainDays: 30 },
  );
  const subdomains = new DnsSubdomainsService(
    access,
    { findByIdOrThrow: jest.fn().mockResolvedValue(subscription) } as never,
    grants as never,
    planZones as never,
    zonesService as never,
    reserved as never,
    holds as never,
    events,
  );
  const assignments = new DnsAssignmentsService(
    access,
    items as never,
    grants as never,
    zonesService as never,
    accounts as never,
    ownDomains,
    records,
    owned as never,
    events,
  );
  const grantsService = new DnsGrantsService(
    access,
    zones as never,
    grants as never,
    zonesService as never,
    subdomains,
    assignments,
    owned as never,
    cleanup,
    events,
  );
  const ownedRecords = new DnsOwnedRecordsService(
    access,
    grants as never,
    zonesService as never,
    records,
    owned as never,
    cleanup,
    events,
  );
  const service = new DnsManagerService(
    access,
    zones as never,
    grants as never,
    planZones as never,
    zonesService as never,
    accounts as never,
    records,
  );

  return {
    subscription,
    moduleRow,
    provider,
    grants,
    zones,
    planZones,
    reserved,
    holds,
    zonesService,
    publish,
    items,
    owned,
    accounts,
    cleanups,
    access,
    records,
    cleanup,
    subdomains,
    assignments,
    grantsService,
    ownedRecords,
    service,
  };
}
