import { RegistrarError } from '@forepath/decabill/backend/util-contributor-host';

import { DomainSearchService } from './domain-search.service';

jest.mock('@forepath/decabill/backend/util-contributor-host', () => ({
  ...jest.requireActual('@forepath/decabill/backend/util-contributor-host'),
  hasCompleteProviderCredentials: (providerId: string) => providerId !== 'incomplete',
}));

const PLAN = {
  id: 'p1',
  name: 'Domains',
  providerConfigDefaults: {},
  allowedProviders: ['opensrs', 'cheap', 'incomplete'],
  serviceType: { provider: 'opensrs', allowedProviders: ['opensrs', 'cheap', 'incomplete'], providerDefaults: {} },
};
const CAPABILITIES = { register: true };

describe('DomainSearchService', () => {
  const api = { checkAvailability: jest.fn(), listDomains: jest.fn() };
  const domains = { findLiveByName: jest.fn() };
  const registrars = { api: () => api, ids: () => ['opensrs'], displayName: (id: string) => id.toUpperCase() };
  const tlds = { domainPlans: jest.fn(), offersOfPlan: jest.fn(), offerFor: jest.fn() };
  const cloud = { accountOf: jest.fn(), providerDefaultsFor: jest.fn() };
  const service = new DomainSearchService(domains as never, registrars as never, tlds as never, cloud as never);

  beforeEach(() => {
    jest.resetAllMocks();
    tlds.domainPlans.mockResolvedValue([PLAN]);
    tlds.offerFor.mockImplementation(async (_plan: object, providerId: string) => ({
      providerId,
      renew: providerId === 'cheap' ? 5 : 10,
    }));
    api.checkAvailability.mockResolvedValue('available');
    cloud.accountOf.mockResolvedValue({ userId: 'u1', isActive: true, providerId: 'opensrs' });
    cloud.providerDefaultsFor.mockResolvedValue({});
  });

  it('lists the endings of a plan with their registrars and without prices', async () => {
    const offer = { providerId: 'opensrs', renew: 10, capabilities: CAPABILITIES, contactFields: [] };

    tlds.offersOfPlan.mockResolvedValue([
      { ...offer, tld: 'org' },
      { ...offer, tld: 'com' },
      { ...offer, tld: 'com', providerId: 'cheap' },
    ]);
    const registrar = (id: string): object => ({
      id,
      name: id.toUpperCase(),
      capabilities: CAPABILITIES,
      contactFields: [],
    });

    await expect(service.listPlans()).resolves.toEqual([{ id: 'p1', name: 'Domains' }]);
    await expect(service.listTlds('p1')).resolves.toEqual([
      { tld: 'com', registrars: [registrar('opensrs'), registrar('cheap')] },
      { tld: 'org', registrars: [registrar('opensrs')] },
    ]);
    await expect(service.listTlds('p2')).rejects.toMatchObject({ status: 404 });
  });

  it('checks names at the registrar with the cheapest renewal', async () => {
    const [free, invalid] = await service.check('u1', { planId: 'p1', names: ['Example.com', 'no domain'] });

    expect(free).toEqual({
      name: 'example.com',
      displayName: 'example.com',
      availability: 'available',
      registrar: { id: 'cheap', name: 'CHEAP' },
    });
    expect(invalid).toMatchObject({ availability: 'invalid', registrar: null });
    expect(tlds.offerFor).not.toHaveBeenCalledWith(PLAN, 'incomplete', expect.anything(), expect.anything());
  });

  it('says when an ending is not offered or the registrar does not answer', async () => {
    api.checkAvailability.mockRejectedValueOnce(new Error('down'));
    expect((await service.check('u1', { planId: 'p1', names: ['a.com'] }))[0].availability).toBe('unknown');

    tlds.offerFor.mockResolvedValue(null);
    expect((await service.check('u1', { planId: 'p1', names: ['a.com'] }))[0].availability).toBe('unsupported');
  });

  it('uses only the registrar of an own account', async () => {
    const [found] = await service.check('u1', { planId: 'p1', names: ['a.com'], customerCloudAccountId: 'a1' });

    expect(found.registrar?.id).toBe('opensrs');
  });

  it('lists only free domains of an own, active registrar account', async () => {
    domains.findLiveByName.mockImplementation(async (name: string) => (name === 'taken.com' ? {} : null));
    api.listDomains.mockResolvedValue([
      { name: 'free.com', status: 'active' },
      { name: 'taken.com', status: 'active' },
      { name: 'old.com', status: 'expired' },
    ]);

    await expect(service.listConnectable('u1', 'a1')).resolves.toEqual([{ name: 'free.com', expiresAt: null }]);
    await expect(service.listConnectable('u2', 'a1')).rejects.toMatchObject({ status: 404 });
    cloud.accountOf.mockResolvedValue({ userId: 'u1', isActive: false, providerId: 'opensrs' });
    await expect(service.listConnectable('u1', 'a1')).rejects.toMatchObject({ status: 404 });
    cloud.accountOf.mockResolvedValue({ userId: 'u1', isActive: true, providerId: 'hetzner' });
    await expect(service.listConnectable('u1', 'a1')).rejects.toMatchObject({ status: 404 });
  });

  it('answers a refused access without the text of the registrar', async () => {
    api.listDomains.mockRejectedValue(new RegistrarError('raw text', 'refused', 'credentials_rejected'));
    const error = await service.listConnectable('u1', 'a1').catch((failure) => failure);

    expect(error.getResponse()).toMatchObject({ code: 'DOMAIN_REGISTRAR_ERROR', reason: 'credentials_rejected' });
    expect(JSON.stringify(error.getResponse())).not.toContain('raw text');
  });
});
