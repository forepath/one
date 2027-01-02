import {
  RegistrarError,
  type DomainRegistrarApi,
  type RegistrarContact,
  type RegistrarDomain,
} from '@forepath/decabill/backend/util-contributor-host';
import { ConflictException } from '@nestjs/common';

import { SubscriptionStatus } from '../../../entities/subscription.entity';
import type { DomainOperationEntity } from '../entities/domain-operation.entity';
import type { DomainEntity } from '../entities/domain.entity';

import { DomainLifecycleService } from './domain-lifecycle.service';
import { DomainZonesService } from './domain-zones.service';

const DAY = 24 * 60 * 60_000;
const NOW = new Date('2027-01-10T10:00:00Z');
const ZONE_NS = ['ns1.dns.example', 'ns2.dns.example'];
const OWNER = { type: 'person', firstName: 'Ada', lastName: 'L' } as RegistrarContact;
const inDays = (days: number, from = Date.now()) => new Date(from + days * DAY);

/** One domain with an in-memory registrar and in-memory tables. */
function setup(
  options: { domain?: Partial<DomainEntity>; api?: Partial<DomainRegistrarApi>; remote?: RegistrarDomain } = {},
) {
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
  const open = () => operations.filter((entry) => ['sending', 'waiting', 'unclear'].includes(entry.status));
  const domains = {
    findDue: jest.fn(async () =>
      domain.nextCheckAt.getTime() <= Date.now() && domain.status !== 'ended' ? [domain] : [],
    ),
    findBySubscription: jest.fn(async () => domain),
    findByIdOrThrow: jest.fn(async () => domain),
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
    findOpen: jest.fn(async () => open()),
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
  const service = new DomainLifecycleService(
    domains as never,
    operationRows as never,
    { access: jest.fn(async () => ({ api, credentials: {} })) } as never,
    contacts as never,
    new DomainZonesService(dns as never, domains as never),
    { offerFor: jest.fn(async () => ({ renew: 12.5 })) } as never,
    events as never,
    core as never,
    { findById: jest.fn(async () => subscription), findByIdOrThrow: jest.fn(async () => subscription) } as never,
    { findByIdWithRelations: jest.fn(async () => item) } as never,
    { findByIdOrThrow: jest.fn(async () => plan) } as never,
  );
  const published = () => events.publish.mock.calls.map(([type]) => type);
  const reported = () => core.report.mock.calls.map(([report]) => report.type);
  /** Runs the job after a while. */
  const after = async (ms: number) => {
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
    plan,
    dns,
    contacts,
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

function active(days: number, more: Partial<DomainEntity> = {}, api?: Partial<DomainRegistrarApi>) {
  const expiresAt = inDays(days, NOW.getTime());

  return setup({
    domain: { ...ACTIVE, expiresAt, ...more },
    remote: { name: 'example.com', status: 'active', expiresAt, nameservers: ZONE_NS, autoRenew: false },
    api,
  });
}

describe('DomainLifecycleService', () => {
  beforeEach(() => jest.useFakeTimers({ now: NOW, doNotFake: ['nextTick', 'setImmediate'] }));
  afterEach(() => jest.useRealTimers());

  describe('orders', () => {
    it('registers, creates the zone, sets its nameservers and switches the automatic renewal off', async () => {
      const t = setup();

      await t.service.provision('s1');

      expect(t.paid.register).toBe(1);
      expect(t.domain).toMatchObject({ status: 'active', zoneState: 'ready', nameservers: ZONE_NS, autoRenew: false });
      expect(t.api.setNameservers).toHaveBeenCalledWith('example.com', ZONE_NS, {});
      expect(t.reported()).toEqual(['ready']);
      expect(t.published()).toEqual(['domain.activated']);
      expect(t.operations.map((entry) => entry.status)).toEqual(['succeeded']);
    });

    it('waits while staff has to confirm the order and orders afterwards', async () => {
      const t = setup();

      t.subscription.status = SubscriptionStatus.PENDING_CONFIRMATION;
      await t.service.runDue();
      expect(t.paid.register).toBe(0);
      expect(t.domain.status).toBe('ordered');

      t.subscription.status = SubscriptionStatus.ACTIVE;
      await t.service.provision('s1');
      expect(t.paid.register).toBe(1);
    });

    it('ends an order whose subscription is over without buying', async () => {
      const t = setup();

      t.subscription.status = SubscriptionStatus.CANCELED;
      await t.service.runDue();

      expect(t.paid.register).toBe(0);
      expect(t.domain.status).toBe('ended');
    });

    it('looks a lost answer up and never sends the order again', async () => {
      const t = setup();

      t.api.register.mockImplementationOnce(async () => {
        t.paid.register += 1;
        t.registrar.remote = { name: 'example.com', status: 'active', expiresAt: inDays(365) };

        throw new RegistrarError('timeout', 'unknown', 'unreachable');
      });
      await t.service.provision('s1');
      expect(t.domain.status).toBe('pending');
      expect(t.operations[0].status).toBe('unclear');

      await t.after(10 * 60_000);

      expect(t.domain.status).toBe('active');
      expect(t.paid.register).toBe(1);
    });

    it('refuses an unclear order that never appeared, so it can be tried again', async () => {
      const t = setup();

      t.api.register.mockRejectedValueOnce(new RegistrarError('timeout', 'unknown', 'unreachable'));
      await t.service.provision('s1');
      await t.after(6 * 60_000);
      expect(t.domain.status).toBe('pending');

      await t.after(61 * 60_000);

      expect(t.domain).toMatchObject({ status: 'failed', errorCode: 'unreachable' });
      expect(t.reported()).toEqual(['failed']);
      expect(t.api.register).toHaveBeenCalledTimes(1);
    });

    it('keeps the order when the operator account has no balance and goes on once it has', async () => {
      const t = setup();

      t.api.register.mockRejectedValueOnce(new RegistrarError('balance', 'refused', 'insufficient_balance'));
      await t.service.provision('s1');
      expect(t.domain).toMatchObject({ status: 'ordered', errorCode: 'insufficient_balance' });

      await t.after(16 * 60_000);

      expect(t.domain).toMatchObject({ status: 'active', errorCode: null });
    });

    it('refuses the order when the own account of the customer has no balance', async () => {
      const t = setup({ domain: { customerCloudAccountId: 'a1' } });

      t.api.register.mockRejectedValueOnce(new RegistrarError('balance', 'refused', 'insufficient_balance'));
      await t.service.provision('s1');

      expect(t.domain.status).toBe('failed');
      expect(t.published()).toEqual(['domain.failed']);
    });

    it.each(['taken', 'premium'] as const)('does not buy a %s name', async (availability) => {
      const t = setup();

      t.api.checkAvailability.mockResolvedValueOnce(availability);
      await t.service.provision('s1');

      expect(t.paid.register).toBe(0);
      expect(t.domain).toMatchObject({ status: 'failed', errorCode: 'unavailable' });
    });

    it('forgets the transfer code once it was sent and keeps the nameservers', async () => {
      const t = setup({ domain: { action: 'transfer', authCode: 'secret' } });

      await t.service.provision('s1');
      expect(t.domain).toMatchObject({ status: 'pending', authCode: null });
      expect(t.api.transferIn).toHaveBeenCalledWith(expect.objectContaining({ authCode: 'secret' }), {});

      t.registrar.remote = {
        name: 'example.com',
        status: 'active',
        expiresAt: inDays(400),
        nameservers: ['ns.old.example'],
      };
      await t.after(3 * 60_000);

      expect(t.domain).toMatchObject({ status: 'active', zoneState: 'kept', nameservers: ['ns.old.example'] });
      expect(t.api.setNameservers).not.toHaveBeenCalled();
      expect(t.paid.transfer).toBe(1);
    });

    it('connects an existing domain without paying anything', async () => {
      const t = setup({
        domain: { action: 'connect', customerCloudAccountId: 'a1' },
        remote: {
          name: 'example.com',
          status: 'active',
          expiresAt: inDays(200, NOW.getTime()),
          nameservers: ['ns.old.example'],
        },
      });

      await t.service.provision('s1');

      expect(t.domain).toMatchObject({ status: 'active', zoneState: 'kept' });
      expect(t.paid).toEqual({ register: 0, renew: 0, transfer: 0 });
    });

    it('leaves a zone of somebody else to staff', async () => {
      const t = setup();

      t.dns.ensureDomainZone.mockRejectedValueOnce(new ConflictException('taken'));
      await t.service.provision('s1');

      expect(t.domain).toMatchObject({ status: 'active', zoneState: 'blocked' });
    });
  });

  describe('running domains', () => {
    it('renews once within the lead time and reports the new price', async () => {
      const t = active(10);

      await t.service.runDue();
      t.domain.nextCheckAt = new Date();
      await t.after(60_000);

      expect(t.paid.renew).toBe(1);
      expect(t.domain.expiresAt?.getTime()).toBe(NOW.getTime() + 375 * DAY);
      expect(t.core.report).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'renewed', payload: { regularPrice: 12.5 } }),
      );
      expect(t.published()).toEqual(['domain.renewed']);
    });

    it('does not renew before the lead time', async () => {
      const t = active(30);

      await t.service.runDue();

      expect(t.paid.renew).toBe(0);
    });

    it('reports no price for a domain in the own account of the customer', async () => {
      const t = active(10, { customerCloudAccountId: 'a1' });

      await t.service.runDue();

      expect(t.core.report).toHaveBeenCalledWith(expect.objectContaining({ type: 'renewed', payload: {} }));
    });

    it.each(['cancelled', 'suspended'] as const)('lets a %s domain expire and says so once', async (reason) => {
      const t = active(10);

      if (reason === 'cancelled') t.subscription.cancelEffectiveAt = inDays(10);
      else t.item.suspendedAt = new Date();

      await t.service.runDue();
      await t.after(13 * 60 * 60_000);

      expect(t.paid.renew).toBe(0);
      expect(t.published()).toEqual(['domain.expiring']);
    });

    it('never pays a year twice when the answer of a renewal got lost', async () => {
      const t = active(10);

      t.api.renew.mockImplementationOnce(async () => {
        t.paid.renew += 1;
        (t.registrar.remote as RegistrarDomain).expiresAt = inDays(375, NOW.getTime());

        throw new RegistrarError('timeout', 'unknown', 'unreachable');
      });
      await t.service.runDue();
      await t.after(6 * 60_000);

      expect(t.paid.renew).toBe(1);
      expect(t.operations[0].status).toBe('succeeded');
      expect(t.published()).toEqual(['domain.renewed']);
    });

    it('tries a refused renewal again and tells about it once', async () => {
      const t = active(10);

      t.api.renew
        .mockRejectedValueOnce(new RegistrarError('no', 'refused', 'rejected'))
        .mockRejectedValueOnce(new RegistrarError('no', 'refused', 'rejected'));
      await t.service.runDue();
      await t.after(7 * 60 * 60_000);
      await t.after(7 * 60 * 60_000);

      expect(t.published()).toEqual(['domain.renewal_failed', 'domain.renewed']);
      expect(t.domain.errorCode).toBeNull();
    });

    it('repeats a renewal that did not reach the registrar without a message', async () => {
      const t = active(10);

      t.api.renew.mockRejectedValueOnce(new RegistrarError('down', 'not_sent', 'unreachable'));
      await t.service.runDue();
      expect(t.published()).toEqual([]);

      await t.after(61 * 60_000);
      expect(t.paid.renew).toBe(1);
    });

    it('keeps the automatic renewal of a registrar that only renews by itself, until the contract ends', async () => {
      const t = active(100, {}, { renew: undefined });

      await t.service.runDue();
      expect(t.api.setAutoRenew).toHaveBeenLastCalledWith('example.com', true, {});

      t.subscription.cancelEffectiveAt = inDays(100, NOW.getTime());
      await t.after(13 * 60 * 60_000);
      expect(t.api.setAutoRenew).toHaveBeenLastCalledWith('example.com', false, {});
    });

    it('gives a missing domain up only after hours', async () => {
      const t = active(100);

      t.registrar.remote = null;
      await t.service.runDue();
      expect(t.domain.status).toBe('active');

      await t.after(7 * 60 * 60_000);
      expect(t.domain.status).toBe('ended');
      expect(t.reported()).toEqual(['ended_elsewhere']);
    });

    it('ends the contract at once when the registrar reports a transfer away', async () => {
      const t = active(100);

      (t.registrar.remote as RegistrarDomain).status = 'transferred_away';
      await t.service.runDue();

      expect(t.domain.status).toBe('ended');
      expect(t.published()).toEqual(['domain.ended']);
    });

    it('shows a rejected access as long as it lasts', async () => {
      const t = active(100);

      t.api.getDomain.mockRejectedValueOnce(new RegistrarError('no', 'refused', 'credentials_rejected'));
      await t.service.runDue();
      expect(t.domain.errorCode).toBe('credentials_rejected');

      await t.after(16 * 60_000);
      expect(t.domain.errorCode).toBeNull();
    });

    it('stops everything after the contract, without deleting the domain', async () => {
      const t = active(10);

      await t.service.endContract('s1');
      await t.service.runDue();

      expect(t.domain).toMatchObject({ status: 'active', contractEndedAt: NOW });
      expect(t.paid.renew).toBe(0);
      expect(t.api.setAutoRenew).not.toHaveBeenCalledWith('example.com', true, {});
    });

    it('switches the automatic renewal off when the contract ended at once', async () => {
      const t = active(100, { autoRenew: true }, { renew: undefined });

      (t.registrar.remote as RegistrarDomain).autoRenew = true;
      await t.service.endContract('s1');
      await t.service.runDue();

      expect(t.api.setAutoRenew).toHaveBeenCalledWith('example.com', false, {});
    });

    it('leaves a domain in an own account alone after the contract', async () => {
      const t = active(10, { customerCloudAccountId: 'a1' });

      await t.service.endContract('s1');

      expect(t.domain.status).toBe('ended');
      expect(t.published()).toEqual(['domain.ended']);
    });

    it('skips a domain another process works on', async () => {
      const t = active(10);

      t.domains.lock.mockResolvedValueOnce(false);
      await t.service.runDue();

      expect(t.api.getDomain).not.toHaveBeenCalled();
    });
  });

  it.each(['transfer', 'register'] as const)(
    'never hands over a domain that is in the account already (%s with a lost answer)',
    async (action) => {
      const lost = jest.fn(async () => {
        throw new RegistrarError('timeout', 'unknown', 'unreachable');
      });
      const t = setup({
        domain: { action, authCode: 'code' },
        remote: { name: 'example.com', status: 'active', expiresAt: inDays(200) },
        api: { transferIn: lost, register: lost },
      });

      await t.service.provision('s1');
      await t.after(DAY / 24);

      expect(lost).not.toHaveBeenCalled();
      expect(t.domain).toMatchObject({ status: 'failed', errorCode: 'unavailable', activatedAt: null });
      expect(t.published()).toEqual(['domain.failed']);
    },
  );
});
