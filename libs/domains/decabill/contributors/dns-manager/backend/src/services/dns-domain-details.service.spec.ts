import { DnsDomainDetailsService } from './dns-domain-details.service';

const ZONE = { id: 'zone-1', name: 'example.org', providerType: 'mock', customerDnsAccountId: null } as never;

describe('DnsDomainDetailsService', () => {
  const grants = { findByZoneId: jest.fn() };
  const services = { findBySubscriptionIds: jest.fn(), findLiveProvisionedWithActiveModule: jest.fn() };
  const hosting = { requireProviderOrNull: jest.fn(), providerForZone: jest.fn() };
  const accounts = { summaries: jest.fn(), modesOfPlans: jest.fn() };
  const details = new DnsDomainDetailsService(grants as never, services as never, hosting as never, accounts as never);

  beforeEach(() => jest.resetAllMocks());

  it('groups the services by subscription and asks once for each', async () => {
    services.findBySubscriptionIds.mockResolvedValue([
      { id: 'i1', subscriptionId: 'sub-1' },
      { id: 'i2', subscriptionId: 'sub-1' },
    ]);

    const found = await details.servicesOf([{ subscriptionId: 'sub-1' }, { subscriptionId: 'sub-1' }] as never);

    expect(services.findBySubscriptionIds).toHaveBeenCalledWith(['sub-1']);
    expect(found.get('sub-1')?.map(({ id }) => id)).toEqual(['i1', 'i2']);
  });

  it('offers each service once and only those the plan allows', async () => {
    grants.findByZoneId.mockResolvedValue([{ subscriptionId: 'sub-1' }]);
    services.findLiveProvisionedWithActiveModule.mockResolvedValue([
      { id: 'i1', subscriptionId: 'sub-1' },
      { id: 'i2', subscriptionId: 'sub-2', subscription: { planId: 'p2', number: 'SUB-2' } },
      { id: 'i3', subscriptionId: 'sub-2', subscription: { planId: 'p2', number: 'SUB-2' } },
      { id: 'i4', subscriptionId: 'sub-3', subscription: { planId: 'p3' } },
    ]);
    accounts.modesOfPlans.mockResolvedValue(new Map([['p3', 'required']]));

    await expect(details.listAssignableServices(ZONE, 'user-1')).resolves.toEqual([
      { subscriptionId: 'sub-2', itemId: 'i2', name: 'SUB-2', subscriptionNumber: 'SUB-2', suspended: false },
    ]);
  });

  it('shows no record types for an unknown provider', () => {
    hosting.requireProviderOrNull.mockReturnValue(null);

    expect(details.withDetails({} as never, ZONE, 100)).toEqual({
      capabilities: { recordTypes: [], proxied: false },
      recordQuota: 100,
    });
  });
});
