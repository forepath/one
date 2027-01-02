import { OffersOfProfilesService } from './offers-of-profiles.service';
import { inTenant, rowsByTable } from './testing/records.testing';

describe('OffersOfProfilesService', () => {
  const query = jest.fn();
  const service = new OffersOfProfilesService({ query } as never);

  it('counts offers that wait for an answer', async () => {
    query.mockImplementation(rowsByTable({ billing_offers: [{ pending: '4' }] }));

    await expect(inTenant(() => service.countForCustomer({ userId: 'u1' }))).resolves.toEqual({ pendingOffers: 4 });
  });

  it('keeps the currency while an offer is open or not delivered', async () => {
    const manager = { query: jest.fn().mockResolvedValue([{ count: '1' }]) };

    await expect(service.listCurrencyBlockers('u1', manager as never)).resolves.toEqual([
      { reason: 'offers', count: 1 },
    ]);

    const [[sql]] = manager.query.mock.calls;

    expect(sql).toContain("o.status = 'archived' OR (o.status = 'accepted'");
    expect(sql).toContain("li.fulfillment_status <> 'completed'");
  });

  it('only counts accepted offers as using a reference', async () => {
    query.mockResolvedValue([]);
    await service.listUsedReferences('u1', [{ kind: 'project', value: 'Web' }]);

    expect(query).toHaveBeenLastCalledWith(expect.stringContaining("status = 'accepted'"), ['u1', ['web']]);
  });
});
