import type { DomainRegistrarApi } from '../../shared/domain-registrar.types';
import { RegistrarError } from '../../shared/domain-registrar.types';
import type { DomainEntity } from '../entities/domain.entity';

import { DomainsService } from './domains.service';

jest.mock('@forepath/identity/backend', () => ({
  ...jest.requireActual('@forepath/identity/backend'),
  getAuthenticationMethod: jest.fn(() => 'users'),
}));

const DAY = 24 * 60 * 60_000;
const OWN = { userId: 'u1' };
const ALL = {
  contacts: true,
  nameservers: true,
  dnssec: true,
  transferLock: true,
  privacy: true,
  authCode: true,
  autoRenewControl: true,
};
const DS = { keyTag: 1, algorithm: 13, digestType: 2, digest: 'AB' };

function setup(more: Partial<DomainEntity> = {}, capabilities: object = {}) {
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
    expiresAt: new Date(Date.now() + 60 * DAY),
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
  const track = (name: string) => jest.fn(async () => void calls.push(name));
  const api = {
    setNameservers: track('nameservers'),
    setLock: track('lock'),
    setPrivacy: track('privacy'),
    setContacts: track('contacts'),
    setDsRecords: track('ds'),
    setAutoRenew: track('autoRenew'),
    renew: jest.fn(),
    getAuthCode: jest.fn(async () => 'code-123'),
    listDomains: jest.fn(),
  } as unknown as jest.Mocked<Required<DomainRegistrarApi>>;
  const domains = {
    findOwned: jest.fn(async (_id: string, userId: string) => {
      if (userId !== domain.userId) throw new Error('not found');

      return domain;
    }),
    findByIdOrThrow: jest.fn(async () => domain),
    update: jest.fn(async (_domain: DomainEntity, columns: object) => Object.assign(domain, columns)),
    reopen: jest.fn(async (_domain: DomainEntity, columns: object) => {
      if (domain.status !== 'failed') return false;

      Object.assign(domain, columns, { status: 'ordered' });

      return true;
    }),
    lock: jest.fn(async () => true),
    unlock: jest.fn(async () => undefined),
    findLiveByName: jest.fn(async (name: string) => (name === 'taken.com' ? domain : null)),
  };
  const item = { suspendedAt: null as Date | null };
  const contract = { running: true, endsAt: null as Date | null, suspended: false, unconfirmed: false };
  const lifecycle = {
    contractOf: jest.fn(async () => contract),
    renew: jest.fn(async () => true),
    run: jest.fn(async () => undefined),
  };
  const events = { record: jest.fn(async () => undefined) };
  const dns = {
    supportsDnssec: jest.fn(async () => true),
    dnssec: jest.fn(async (): Promise<{ ds: object | null }> => ({ ds: DS })),
  };
  const zone = { id: 'z1', nameservers: ['ns1.dns.example', 'ns2.dns.example'] };
  const users = { findByIdForTenant: jest.fn(async () => ({ passwordHash: 'x' })) };
  const assertStepUp = jest.fn(async (): Promise<void> => undefined);
  const cloud = {
    accountOf: jest.fn(async () => ({ userId: 'u1', isActive: true, providerId: 'opensrs' })),
    providerDefaultsFor: jest.fn(async () => ({})),
  };
  const contacts = { assertUsable: jest.fn(), forRegistrar: jest.fn(async () => ({ owner: {} })) };
  const core = { report: jest.fn() };
  const service = new DomainsService(
    domains as never,
    {} as never,
    {} as never,
    contacts as never,
    {
      api: () => api,
      ids: () => ['opensrs'],
      access: async () => ({ api, credentials: {} }),
      displayName: () => 'OpenSRS',
    } as never,
    { offerFor: async () => ({ capabilities: { ...ALL, ...capabilities }, contactFields: [] }) } as never,
    { find: async () => zone, createZone: async () => zone } as never,
    lifecycle as never,
    events as never,
    core as never,
    dns as never,
    { findByIdWithRelations: async () => item } as never,
    cloud as never,
    users as never,
    { get: () => ({ assertStepUp }) } as never,
  );

  return {
    service,
    domain,
    api,
    calls,
    domains,
    item,
    contract,
    lifecycle,
    events,
    dns,
    assertStepUp,
    cloud,
    core,
    contacts,
  };
}

const code = (value: string) => ({ response: expect.objectContaining({ code: value }) });

describe('DomainsService', () => {
  it('shows what can be changed and when the domain is renewed', async () => {
    const t = setup({}, { privacy: false });
    const view = await t.service.get(OWN, 'd1');

    expect(view.capabilities).toMatchObject({ privacy: false, dnssec: true, renew: true, retry: false });
    expect(view.renewsAt).not.toBeNull();

    t.contract.endsAt = new Date(Date.now() + 60 * DAY);
    expect((await t.service.get(OWN, 'd1')).renewsAt).toBeNull();
  });

  it('shows trouble with the operator account to staff, customers only see a delay', async () => {
    const problem = { status: 'ordered', errorCode: 'insufficient_balance', activatedAt: null } as const;

    expect((await setup(problem).service.get(OWN, 'd1')).errorCode).toBe('delayed');
    expect((await setup(problem).service.get({ asAdmin: true }, 'd1')).errorCode).toBe('insufficient_balance');
    // Their own account is theirs to fix.
    expect((await setup({ ...problem, customerCloudAccountId: 'a1' }).service.get(OWN, 'd1')).errorCode).toBe(
      'insufficient_balance',
    );
    expect((await setup({ ...problem, errorCode: 'invalid_contact' }).service.get(OWN, 'd1')).errorCode).toBe(
      'invalid_contact',
    );
  });

  it('answers a change that fails at the operator account without the reason', async () => {
    const reject = async (more: Partial<DomainEntity>) => {
      const t = setup(more);

      t.api.setLock.mockRejectedValue(new RegistrarError('no', 'refused', 'credentials_rejected'));

      return await t.service.setLock(OWN, 'd1', false).catch((error) => error.getResponse());
    };

    expect(await reject({})).toMatchObject({ statusCode: 503, reason: 'unreachable' });
    expect(await reject({ customerCloudAccountId: 'a1' })).toMatchObject({
      statusCode: 400,
      reason: 'credentials_rejected',
    });
  });

  it('never opens a domain of somebody else', async () => {
    await expect(setup().service.get({ userId: 'u2' }, 'd1')).rejects.toBeDefined();
    await expect(setup().service.setLock({ userId: 'u2' }, 'd1', false)).rejects.toBeDefined();
  });

  it('refuses changes while suspended, busy, unsupported or over', async () => {
    const suspended = setup();

    suspended.item.suspendedAt = new Date();
    await expect(suspended.service.setLock(OWN, 'd1', false)).rejects.toMatchObject({ status: 403 });

    const busy = setup();

    busy.domains.lock.mockResolvedValueOnce(false);
    await expect(busy.service.setLock(OWN, 'd1', false)).rejects.toMatchObject(code('DOMAIN_BUSY'));

    await expect(setup({}, { transferLock: false }).service.setLock(OWN, 'd1', false)).rejects.toMatchObject(
      code('DOMAIN_NOT_SUPPORTED'),
    );
    await expect(setup({ contractEndedAt: new Date() }).service.setLock(OWN, 'd1', false)).rejects.toMatchObject(
      code('DOMAIN_INACTIVE'),
    );
  });

  it('frees the domain and hides the text of the registrar when a change fails', async () => {
    const t = setup();

    t.api.setLock.mockRejectedValueOnce(new RegistrarError('raw text with details', 'refused', 'rejected'));
    const error = await t.service.setLock(OWN, 'd1', false).catch((failure) => failure);

    expect(JSON.stringify(error.response)).not.toContain('raw text');
    expect(error).toMatchObject(code('DOMAIN_REGISTRAR_ERROR'));
    expect(t.domains.unlock).toHaveBeenCalled();
  });

  it('removes the keys before it changes the nameservers', async () => {
    const t = setup({ dsRecords: [DS] });

    await t.service.setNameservers(OWN, 'd1', { mode: 'external', nameservers: ['a.example.net', 'b.example.net'] });

    expect(t.calls).toEqual(['ds', 'nameservers']);
    expect(t.domain).toMatchObject({ nameserverMode: 'external', dsRecords: [], zoneState: 'kept' });
  });

  it.each([[['only.example.net']], [['bad name', 'b.example.net']], [undefined]])(
    'refuses nameservers %j',
    async (names) => {
      await expect(
        setup().service.setNameservers(OWN, 'd1', { mode: 'external', nameservers: names }),
      ).rejects.toMatchObject({ status: 400 });
    },
  );

  it('signs the zone and publishes its key; switching off keeps the zone signed', async () => {
    const t = setup();

    await t.service.setDnssec(OWN, 'd1', { enabled: true });
    expect(t.api.setDsRecords).toHaveBeenCalledWith('example.com', [DS], {});

    await t.service.setDnssec(OWN, 'd1', { enabled: false });
    expect(t.api.setDsRecords).toHaveBeenLastCalledWith('example.com', [], {});
    expect(t.dns.dnssec).toHaveBeenCalledTimes(1);
  });

  it('does not publish anything while the zone has no key yet', async () => {
    const t = setup();

    t.dns.dnssec.mockResolvedValueOnce({ ds: null });
    await expect(t.service.setDnssec(OWN, 'd1', { enabled: true })).rejects.toMatchObject({ status: 400 });
    expect(t.calls).toEqual([]);
  });

  it('needs the keys of external nameservers', async () => {
    const t = setup({ zoneState: 'kept', nameserverMode: 'external' });

    await expect(t.service.setDnssec(OWN, 'd1', { enabled: true })).rejects.toMatchObject({ status: 400 });
    await t.service.setDnssec(OWN, 'd1', { enabled: true, dsRecords: [{ ...DS, digest: 'ab' }] });
    expect(t.domain.dsRecords).toEqual([DS]);
  });

  it('shows the transfer code only after a confirmation and never records it', async () => {
    const t = setup({ contractEndedAt: new Date() });

    t.assertStepUp.mockRejectedValueOnce(new Error('wrong password'));
    await expect(t.service.revealAuthCode(OWN, { userId: 'u1' }, 'd1', {})).rejects.toThrow('wrong password');
    expect(t.api.getAuthCode).not.toHaveBeenCalled();

    await expect(t.service.revealAuthCode(OWN, { userId: 'u1' }, 'd1', {})).resolves.toEqual({ authCode: 'code-123' });
    expect(JSON.stringify([t.events.record.mock.calls, t.domains.update.mock.calls])).not.toContain('code-123');
  });

  it('renews early only from 90 days before the expiry and while the contract goes on', async () => {
    await expect(setup({ expiresAt: new Date(Date.now() + 200 * DAY) }).service.renew(OWN, 'd1')).rejects.toMatchObject(
      code('DOMAIN_NOT_SUPPORTED'),
    );

    const ending = setup();

    ending.contract.endsAt = ending.domain.expiresAt;
    await expect(ending.service.renew(OWN, 'd1')).rejects.toMatchObject(code('DOMAIN_INACTIVE'));

    const t = setup();

    await t.service.renew(OWN, 'd1');
    expect(t.lifecycle.renew).toHaveBeenCalledTimes(1);
  });

  it('tries only refused orders again; a transfer needs a new code', async () => {
    await expect(setup().service.retry(OWN, 'd1', {})).rejects.toMatchObject(code('DOMAIN_INACTIVE'));

    const t = setup({ status: 'failed', action: 'transfer', activatedAt: null });

    await expect(t.service.retry(OWN, 'd1', {})).rejects.toMatchObject(code('DOMAIN_AUTH_CODE_REQUIRED'));
    await t.service.retry(OWN, 'd1', { authCode: ' new ' });
    expect(t.domain).toMatchObject({ status: 'ordered', authCode: 'new' });
    expect(t.core.report).toHaveBeenCalledWith(expect.objectContaining({ type: 'retrying' }));
    expect(t.lifecycle.run).toHaveBeenCalled();
  });

  it('does not put an order back that another request took up in the meantime', async () => {
    const t = setup({ status: 'failed', activatedAt: null });

    t.domains.reopen.mockResolvedValueOnce(false);
    await expect(t.service.retry(OWN, 'd1', {})).rejects.toMatchObject(code('DOMAIN_BUSY'));
    expect(t.core.report).not.toHaveBeenCalled();
    expect(t.lifecycle.run).not.toHaveBeenCalled();
  });

  it('lists only free domains of an own, active registrar account', async () => {
    const t = setup();

    t.api.listDomains.mockResolvedValue([
      { name: 'free.com', status: 'active' },
      { name: 'taken.com', status: 'active' },
      { name: 'old.com', status: 'expired' },
    ]);
    await expect(t.service.listConnectable('u1', 'a1')).resolves.toEqual([{ name: 'free.com', expiresAt: null }]);
    await expect(t.service.listConnectable('u2', 'a1')).rejects.toMatchObject({ status: 404 });
  });
});
