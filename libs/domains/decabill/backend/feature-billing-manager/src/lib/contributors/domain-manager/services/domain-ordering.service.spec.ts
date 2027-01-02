import type { DomainRegistrarApi } from '@forepath/decabill/backend/util-contributor-host';

import type { DomainEntity } from '../entities/domain.entity';

import { DomainOrderingService } from './domain-ordering.service';

const OWNER = '11111111-1111-4111-8111-111111111111';
const ACCOUNT = '22222222-2222-4222-8222-222222222222';
const CAPABILITIES = { register: true, transferIn: true, nameservers: true, privacy: true };

function setup(options: { existing?: Partial<DomainEntity>; capabilities?: object; availability?: string } = {}) {
  const offer = {
    providerId: 'opensrs',
    tld: 'com',
    register: 9,
    renew: 12,
    transfer: 11,
    capabilities: { ...CAPABILITIES, ...options.capabilities },
    contactFields: [{ key: 'vat', label: 'VAT', required: true }],
  };
  const api = {
    checkAvailability: jest.fn(async () => options.availability ?? 'available'),
    getDomain: jest.fn(async (): Promise<object | null> => ({ name: 'example.com' })),
  } as unknown as jest.Mocked<DomainRegistrarApi>;
  const tlds = {
    offerFor: jest.fn(async (_plan: unknown, _provider: string, name: string) =>
      name.endsWith('.com') ? offer : null,
    ),
    priceOf: jest.fn(() => ({ regular: 12, first: 9 })),
    offersOfPlan: jest.fn(async (): Promise<object[]> => [offer]),
  };
  const contacts = { assertUsable: jest.fn(async () => undefined) };
  const domains = {
    findLiveByName: jest.fn(async () => (options.existing ?? null) as DomainEntity | null),
    findBySubscription: jest.fn(),
    create: jest.fn(async (data: object) => data),
    update: jest.fn(),
  };
  const subscriptions = { findByIdOrThrow: jest.fn() };
  const dns = { assertDnsAccount: jest.fn(async () => undefined) };
  const service = new DomainOrderingService(
    tlds as never,
    contacts as never,
    { api: () => api } as never,
    domains as never,
    subscriptions as never,
    dns as never,
  );
  const prepare = (config: Record<string, unknown>, account: string | null = null) =>
    service.prepare({
      plan: { id: 'p1', autoRecalculatePriceDaily: true },
      provider: 'opensrs',
      userId: 'u1',
      customerCloudAccountId: account,
      providerDefaults: {},
      config,
    } as never);

  return { service, prepare, api, tlds, contacts, domains, subscriptions, dns };
}

const code = (value: string) => ({ response: expect.objectContaining({ code: value }) });
const order = (more: Record<string, unknown> = {}) => ({ domain: 'Example.COM', domainOwnerContactId: OWNER, ...more });

describe('DomainOrderingService', () => {
  it('lists each ending once, at the registrar with the cheapest renewal that supports it', async () => {
    const t = setup();
    const offer = (providerId: string, tld: string, renew: number | null, capabilities: object) => ({
      providerId,
      tld,
      renew,
      capabilities,
    });

    t.tlds.offersOfPlan.mockResolvedValue([
      offer('opensrs', 'com', 12, { register: true, transferIn: true }),
      offer('cloudflare', 'com', 10, { register: true, transferIn: false }),
      offer('opensrs', 'org', null, { register: true, transferIn: true }),
    ]);
    t.tlds.priceOf.mockImplementation(((entry: { renew: number }) => ({ regular: entry.renew, first: 1 })) as never);

    await expect(t.service.listOffers({} as never, ['opensrs', 'cloudflare'])).resolves.toEqual([
      { name: 'com', prices: { register: { regular: 10, first: 1 }, transfer: { regular: 12, first: 1 } } },
    ]);
  });

  it('normalizes a registration, prices it and drops what does not belong to it', async () => {
    const t = setup();
    const { config, price } = await t.prepare(order({ domainAuthCode: 'x', domainPrivacy: 'true' }));

    expect(price).toEqual({ regular: 12, first: 9 });
    expect(config).toMatchObject({ domain: 'example.com', domainAction: 'register', domainPrivacy: true });
    expect(config['domainAuthCode']).toBeUndefined();
    expect(t.contacts.assertUsable).toHaveBeenCalledWith(
      'u1',
      [OWNER, null, null, null],
      [expect.objectContaining({ key: 'vat' })],
    );
  });

  it.each([
    [{ domain: 'not a domain' }, {}, 'DOMAIN_INVALID_NAME'],
    [{ domain: 'example.org' }, {}, 'DOMAIN_TLD_NOT_OFFERED'],
    [order(), { availability: 'taken' }, 'DOMAIN_NOT_AVAILABLE'],
    [order(), { availability: 'premium' }, 'DOMAIN_PREMIUM'],
    [order(), { availability: 'unknown' }, 'DOMAIN_NOT_AVAILABLE'],
    [order({ domainOwnerContactId: undefined }), {}, 'DOMAIN_CONTACT_REQUIRED'],
    [order({ domainAction: 'transfer' }), { availability: 'taken' }, 'DOMAIN_AUTH_CODE_REQUIRED'],
    [order({ domainAction: 'transfer', domainAuthCode: 'x' }), {}, 'DOMAIN_NOT_AVAILABLE'],
    [order({ domainAction: 'transfer' }), { capabilities: { transferIn: false } }, 'DOMAIN_NOT_SUPPORTED'],
    [
      order({ domainNameservers: ['a.example', 'b.example'] }),
      { capabilities: { nameservers: false } },
      'DOMAIN_NOT_SUPPORTED',
    ],
    [order(), { existing: { userId: 'u2', contractEndedAt: null } }, 'DOMAIN_ALREADY_MANAGED'],
  ])('refuses %j with %j: %s', async (config, options, expected) => {
    await expect(setup(options as never).prepare(config)).rejects.toMatchObject(code(expected));
  });

  it('refuses an existing domain of the operator account: it could belong to another customer', async () => {
    await expect(setup().prepare({ domain: 'example.com', domainAction: 'connect' })).rejects.toMatchObject(
      code('DOMAIN_ACCOUNT_REQUIRED'),
    );
  });

  it('connects from an own account only what is in it', async () => {
    const t = setup();
    const connect = { domain: 'example.com', domainAction: 'connect' };

    await expect(t.prepare(connect, ACCOUNT)).resolves.toBeDefined();
    t.api.getDomain.mockResolvedValueOnce(null);
    await expect(t.prepare(connect, ACCOUNT)).rejects.toMatchObject(code('DOMAIN_NOT_IN_ACCOUNT'));
  });

  it('continues an own domain whose contract ended, never one of somebody else', async () => {
    const ended = { userId: 'u1', providerId: 'opensrs', customerCloudAccountId: null, contractEndedAt: new Date() };
    const connect = { domain: 'example.com', domainAction: 'connect' };

    await expect(setup({ existing: ended }).prepare(connect)).resolves.toBeDefined();
    await expect(setup({ existing: { ...ended, userId: 'u2' } }).prepare(connect)).rejects.toMatchObject(
      code('DOMAIN_ALREADY_MANAGED'),
    );
  });

  it('reserves the name without letting the job order it at once', async () => {
    const t = setup();
    const result = await t.service.reserve({
      userId: 'u1',
      subscriptionId: 's1',
      itemId: 'i1',
      provider: 'opensrs',
      customerCloudAccountId: null,
      config: { domain: 'xn--mller-kva.de', domainAction: 'transfer', domainAuthCode: 'secret' },
    });
    const [created] = t.domains.create.mock.calls[0] as [DomainEntity];

    expect(result).toEqual({ displayName: 'müller.de' });
    expect(created).toMatchObject({
      status: 'ordered',
      authCode: 'secret',
      zoneState: 'pending',
      nameserverMode: 'zone',
    });
    expect(created.nextCheckAt.getTime()).toBeGreaterThan(Date.now() + 50 * 60_000);
    expect(t.service.secretConfigKeys).toContain('domainAuthCode');
  });

  it('reports a name taken by a parallel order', async () => {
    const t = setup();

    t.domains.create.mockRejectedValueOnce(Object.assign(new Error('dup'), { code: '23505' }));
    await expect(
      t.service.reserve({
        userId: 'u1',
        subscriptionId: 's1',
        itemId: 'i1',
        provider: 'opensrs',
        customerCloudAccountId: null,
        config: { domain: 'example.com' },
      }),
    ).rejects.toBeDefined();
  });

  it('counts the next period as paid only after a renewal in the operator account', async () => {
    const t = setup();
    const end = new Date('2028-01-01T00:00:00Z');

    t.subscriptions.findByIdOrThrow.mockResolvedValue({ currentPeriodEnd: end });
    t.domains.findBySubscription.mockResolvedValueOnce({ renewedUntil: null });
    await expect(t.service.isNextPeriodCommitted('s1')).resolves.toBe(false);

    const renewed = { renewedUntil: new Date('2029-01-01T00:00:00Z'), customerCloudAccountId: null };

    t.domains.findBySubscription.mockResolvedValueOnce(renewed);
    await expect(t.service.isNextPeriodCommitted('s1')).resolves.toBe(true);
    t.domains.findBySubscription.mockResolvedValueOnce({ ...renewed, customerCloudAccountId: ACCOUNT });
    await expect(t.service.isNextPeriodCommitted('s1')).resolves.toBe(false);
  });
});
