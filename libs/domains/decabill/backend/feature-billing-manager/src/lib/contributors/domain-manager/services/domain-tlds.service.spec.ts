import { registerProviderKind } from '../../../utils/service-kind.utils';
import { RegistrarError, type RegistrarTld } from '../../shared/domain-registrar.types';

import { DomainTldsService } from './domain-tlds.service';

jest.mock('../../../utils/provider-env-defaults.utils', () => ({
  ...jest.requireActual('../../../utils/provider-env-defaults.utils'),
  hasCompleteProviderCredentials: () => true,
}));

const NOW = new Date('2027-01-10T10:00:00Z');
const tld = (name: string, register: number, renew: number): RegistrarTld =>
  ({
    tld: name,
    prices: { currency: 'USD', register, renew, transfer: null },
    capabilities: { register: true },
    contactFields: [],
  }) as unknown as RegistrarTld;

function setup(plan: Record<string, unknown> = {}) {
  registerProviderKind('opensrs', 'domain');
  registerProviderKind('hetzner', 'server');

  const domainPlan = {
    id: 'p1',
    autoRecalculatePriceDaily: true,
    basePrice: '0',
    firstBasePrice: null,
    providerConfigDefaults: {},
    serviceType: { provider: 'opensrs', allowedProviders: ['opensrs'], providerDefaults: {} },
    ...plan,
  };
  const serverPlan = { id: 'p2', serviceType: { provider: 'hetzner', allowedProviders: ['hetzner'] } };
  let rows: Array<Record<string, unknown>> = [];
  const repository = {
    find: jest.fn(async (_ids: string[], name?: string) => rows.filter((row) => !name || row['tld'] === name)),
    newest: jest.fn(async () => (rows[0]?.['updatedAt'] as Date | undefined) ?? null),
    replace: jest.fn(async (_id: string, next: Array<Record<string, unknown>>) => void (rows = next)),
  };
  const api = {
    listTlds: jest.fn(async () => [tld('com', 11, 22), tld('co.uk', 33, 5.5), tld('uk', 33, 33)]),
    getBalance: jest.fn(async (): Promise<{ amount: number; currency: string }> => ({ amount: 50, currency: 'USD' })),
  };
  const plans = { findAllActiveWithServiceType: jest.fn(async () => [domainPlan, serverPlan]), update: jest.fn() };
  const states = { save: jest.fn(), removeOthers: jest.fn() };
  const service = new DomainTldsService(
    repository as never,
    { api: () => api, ratePerEur: async (currency: string) => (currency === 'USD' ? 1.1 : null) } as never,
    plans as never,
    states as never,
  );

  return { service, repository, api, plans, states, domainPlan };
}

describe('DomainTldsService', () => {
  const env = process.env.BILLING_DOMAIN_MIN_BALANCE;

  afterEach(() => {
    if (env === undefined) delete process.env.BILLING_DOMAIN_MIN_BALANCE;
    else process.env.BILLING_DOMAIN_MIN_BALANCE = env;
  });

  it('reads the prices once a day in EUR and shows the lowest renewal as price of the plan', async () => {
    const t = setup();

    await t.service.refreshDue(NOW);
    await t.service.refreshDue(new Date(NOW.getTime() + 60 * 60_000));

    expect(t.api.listTlds).toHaveBeenCalledTimes(1);
    expect(t.plans.update).toHaveBeenCalledWith('p1', { basePrice: '5', firstBasePrice: '30' });
  });

  it('prices a name by its own ending and refuses names below it', async () => {
    const t = setup();

    await t.service.refreshDue(NOW);
    const offer = await t.service.offerFor(t.domainPlan as never, 'opensrs', 'shop.co.uk');

    expect(offer).toMatchObject({ tld: 'co.uk', register: 30, renew: 5, transfer: null });
    expect(t.service.priceOf(offer as never, 'register')).toEqual({ regular: 5, first: 30 });
    expect(t.service.priceOf(offer as never, 'transfer')).toEqual({ regular: 5, first: 5 });
    await expect(t.service.offerFor(t.domainPlan as never, 'opensrs', 'www.shop.com')).resolves.toBeNull();
    await expect(t.service.offerFor(t.domainPlan as never, 'opensrs', 'shop.org')).resolves.toBeNull();
  });

  it('offers only the endings of the plan', async () => {
    const t = setup({ providerConfigDefaults: { domainTlds: '.com, net' } });

    await t.service.refreshDue(NOW);

    await expect(t.service.offerFor(t.domainPlan as never, 'opensrs', 'shop.co.uk')).resolves.toBeNull();
    expect((await t.service.offersOfPlan(t.domainPlan as never)).map((offer) => offer.tld)).toEqual(['com']);
  });

  it('keeps the old prices when the registrar answers with nothing', async () => {
    const t = setup();

    t.api.listTlds.mockResolvedValueOnce([]);
    await t.service.refreshDue(NOW);

    expect(t.repository.replace).not.toHaveBeenCalled();
  });

  it('marks a low balance and a rejected access for staff, not a short outage', async () => {
    const t = setup();

    process.env.BILLING_DOMAIN_MIN_BALANCE = '100';
    await t.service.checkAccounts(NOW);
    expect(t.states.save).toHaveBeenLastCalledWith(expect.objectContaining({ balance: '50.00', balanceLow: true }));

    t.api.getBalance.mockRejectedValueOnce(new RegistrarError('no', 'refused', 'ip_not_allowed'));
    await t.service.checkAccounts(NOW);
    expect(t.states.save).toHaveBeenLastCalledWith(expect.objectContaining({ errorCode: 'ip_not_allowed' }));

    t.states.save.mockClear();
    t.api.getBalance.mockRejectedValueOnce(new RegistrarError('no', 'not_sent', 'unreachable'));
    await t.service.checkAccounts(NOW);
    expect(t.states.save).not.toHaveBeenCalled();
  });
});
