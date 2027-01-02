import {
  type DomainRegistrarApi,
  type RegistrarContact,
  type RegistrarDomain,
  SubscriptionStatus,
} from '@forepath/decabill/backend/util-contributor-host';

import { DAY_MS } from '../constants/domain-manager.constants';
import type { DomainOperationEntity } from '../entities/domain-operation.entity';
import type { DomainEntity } from '../entities/domain.entity';
import { DomainContractsService } from '../services/domain-contracts.service';
import { DomainLifecycleService } from '../services/domain-lifecycle.service';
import { DomainOrdersService } from '../services/domain-orders.service';
import { DomainRenewalsService } from '../services/domain-renewals.service';
import { DomainWatchService } from '../services/domain-watch.service';
import { DomainZonesService } from '../services/domain-zones.service';

export const NOW = new Date('2027-01-10T10:00:00Z');
export const ZONE_NS = ['ns1.dns.example', 'ns2.dns.example'];
const OWNER = { type: 'person', firstName: 'Ada', lastName: 'L' } as RegistrarContact;

export const inDays = (days: number, from = Date.now()): Date => new Date(from + days * DAY_MS);

interface DomainProcess {
  service: DomainLifecycleService;
  domain: DomainEntity;
  /** What the registrar has. */
  registrar: { remote: RegistrarDomain | null };
  api: jest.Mocked<Required<DomainRegistrarApi>>;
  /** How often something was bought. */
  paid: { register: number; renew: number; transfer: number };
  operations: DomainOperationEntity[];
  subscription: { status: SubscriptionStatus; cancelEffectiveAt: Date | null };
  item: { suspendedAt: Date | null };
  dns: { ensureDomainZone: jest.Mock };
  domains: { lock: jest.Mock };
  core: { report: jest.Mock };
  published: () => string[];
  reported: () => string[];
  /** Runs the job after a while. */
  after: (ms: number) => Promise<void>;
}

/** One domain with an in-memory registrar and in-memory tables. */
export function createDomainProcess(
  options: { domain?: Partial<DomainEntity>; api?: Partial<DomainRegistrarApi>; remote?: RegistrarDomain } = {},
): DomainProcess {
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
    status: 'ordered',
    errorCode: null,
    activatedAt: null,
    expiresAt: null,
    ownerContactId: 'c1',
    nameserverMode: 'zone',
    nameservers: [],
    zoneState: 'pending',
    dnsZoneId: null,
    customerDnsAccountId: null,
    autoRenew: null,
    transferLock: null,
    privacy: false,
    dsRecords: [],
    ownerVerificationPending: false,
    authCode: null,
    renewedUntil: null,
    contractEndedAt: null,
    expiryNotifiedFor: null,
    missingSince: null,
    nextCheckAt: NOW,
    updatedAt: NOW,
    ...options.domain,
  } as DomainEntity;
  const registrar = { remote: options.remote ?? null };
  const paid = { register: 0, renew: 0, transfer: 0 };
  const api = {
    listTlds: jest.fn(),
    listDomains: jest.fn(),
    checkAvailability: jest.fn(async () => 'available'),
    getDomain: jest.fn(async () => (registrar.remote ? { ...registrar.remote } : null)),
    register: jest.fn(async () => {
      paid.register += 1;
      registrar.remote = {
        name: domain.name,
        status: 'active',
        expiresAt: inDays(365),
        nameservers: [],
        autoRenew: true,
      };

      return registrar.remote;
    }),
    transferIn: jest.fn(async () => {
      paid.transfer += 1;
      registrar.remote = { name: domain.name, status: 'pending_transfer_in' };

      return registrar.remote;
    }),
    renew: jest.fn(async (_name: string, expiry: Date) => {
      paid.renew += 1;
      registrar.remote = { ...(registrar.remote as RegistrarDomain), expiresAt: inDays(365, expiry.getTime()) };

      return registrar.remote;
    }),
    setAutoRenew: jest.fn(async (_name: string, enabled: boolean) => {
      if (registrar.remote) registrar.remote.autoRenew = enabled;
    }),
    setNameservers: jest.fn(async (_name: string, names: string[]) => {
      if (registrar.remote) registrar.remote.nameservers = names;
    }),
    ...options.api,
  } as unknown as jest.Mocked<Required<DomainRegistrarApi>>;
  const operations: DomainOperationEntity[] = [];
  const open = (): DomainOperationEntity[] =>
    operations.filter((entry) => ['sending', 'waiting', 'unclear'].includes(entry.status));
  const domains = {
    listDue: jest.fn(async () =>
      domain.nextCheckAt.getTime() <= Date.now() && domain.status !== 'ended' ? [domain] : [],
    ),
    findBySubscription: jest.fn(async () => domain),
    getById: jest.fn(async () => domain),
    update: jest.fn(async (target: DomainEntity, columns: Partial<DomainEntity>) => {
      Object.assign(domain, columns, { updatedAt: new Date() });

      return Object.assign(target, columns);
    }),
    lock: jest.fn(async () => true),
    unlock: jest.fn(async () => undefined),
  };
  const operationRows = {
    begin: jest.fn(async (_domain: DomainEntity, kind: string, dedupeKey: string) => {
      const existing = operations.find((entry) => entry.dedupeKey === dedupeKey);

      if (existing && existing.status !== 'failed') return null;

      if (existing) return Object.assign(existing, { status: 'sending', attempts: existing.attempts + 1 });

      const created = {
        id: `o${operations.length + 1}`,
        kind,
        dedupeKey,
        status: 'sending',
        attempts: 1,
        updatedAt: new Date(),
      } as DomainOperationEntity;

      operations.push(created);

      return created;
    }),
    finish: jest.fn(async (id: string, status: DomainOperationEntity['status'], errorCode: string | null = null) => {
      Object.assign(operations.find((entry) => entry.id === id) as object, {
        status,
        errorCode,
        updatedAt: new Date(),
      });
    }),
    listOpen: jest.fn(async () => open()),
    hasOpen: jest.fn(async () => open().length > 0),
  };
  const subscription = {
    id: 's1',
    planId: 'p1',
    status: SubscriptionStatus.ACTIVE,
    cancelEffectiveAt: null as Date | null,
  };
  const item = { id: 'i1', suspendedAt: null as Date | null };
  const plan = { id: 'p1', autoRecalculatePriceDaily: true };
  const events = { publish: jest.fn(async (_type: string) => undefined), record: jest.fn() };
  const core = {
    report: jest.fn(async (_report: { type: string }) => undefined),
    processDue: jest.fn(async () => undefined),
  };
  const dns = {
    ensureDomainZone: jest.fn(async () => ({ id: 'z1', status: 'active', nameservers: ZONE_NS })),
    findOwnZone: jest.fn(),
  };
  const contacts = { forRegistrar: jest.fn(async () => ({ owner: OWNER })) };
  const settings = { renewalLeadDays: 14, minBalance: 0, outboundAddresses: undefined };
  const contracts = new DomainContractsService(
    { findById: jest.fn(async () => subscription) } as never,
    { findByIdWithRelations: jest.fn(async () => item) } as never,
  );
  const zones = new DomainZonesService(dns as never, domains as never);
  const renewals = new DomainRenewalsService(
    domains as never,
    operationRows as never,
    { offerFor: jest.fn(async () => ({ renew: 12.5 })) } as never,
    events as never,
    core as never,
    { findByIdOrThrow: jest.fn(async () => subscription) } as never,
    { findByIdOrThrow: jest.fn(async () => plan) } as never,
    settings,
  );
  const orders = new DomainOrdersService(
    domains as never,
    operationRows as never,
    contacts as never,
    zones,
    contracts,
    renewals,
    events as never,
    core as never,
  );
  /** The real services, so that a test sees the whole way of a domain. */
  const service = new DomainLifecycleService(
    domains as never,
    { access: jest.fn(async () => ({ api, credentials: {} })) } as never,
    orders,
    new DomainWatchService(domains as never, contracts, renewals, zones, events as never, core as never),
    events as never,
    core as never,
  );
  const published = (): string[] => events.publish.mock.calls.map(([type]) => type);
  const reported = (): string[] => core.report.mock.calls.map(([report]) => report.type);
  const after = async (ms: number): Promise<void> => {
    jest.setSystemTime(Date.now() + ms);
    await service.runDue();
  };

  return {
    service,
    domain,
    registrar,
    api,
    paid,
    operations,
    subscription,
    item,
    dns,
    domains,
    core,
    published,
    reported,
    after,
  };
}

const ACTIVE: Partial<DomainEntity> = {
  status: 'active',
  activatedAt: NOW,
  zoneState: 'ready',
  nameservers: ZONE_NS,
  dnsZoneId: 'z1',
  autoRenew: false,
};

export function createActiveDomainProcess(
  days: number,
  more: Partial<DomainEntity> = {},
  api?: Partial<DomainRegistrarApi>,
): DomainProcess {
  const expiresAt = inDays(days, NOW.getTime());

  return createDomainProcess({
    domain: { ...ACTIVE, expiresAt, ...more },
    remote: { name: 'example.com', status: 'active', expiresAt, nameservers: ZONE_NS, autoRenew: false },
    api,
  });
}
