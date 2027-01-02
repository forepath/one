import { ShopOfProfilesService } from './shop-of-profiles.service';
import { inTenant, rowsByTable } from './testing/records.testing';

describe('ShopOfProfilesService', () => {
  const query = jest.fn();
  const service = new ShopOfProfilesService({ query } as never);

  it('counts orders and shipments', async () => {
    query.mockImplementation(
      rowsByTable({ billing_article_orders: [{ open: '6', total: '7' }], billing_shipments: [{ open: '8' }] }),
    );

    await expect(inTenant(() => service.countForCustomer({ userId: 'u1' }))).resolves.toEqual({
      openOrders: 6,
      totalOrders: 7,
      openShipments: 8,
    });
  });

  it('asks for used references', async () => {
    query.mockResolvedValue([]);
    await service.listUsedReferences('u1', [{ kind: 'order', value: 'PO-1' }]);

    expect(query).toHaveBeenLastCalledWith(expect.stringContaining('billing_article_orders'), ['u1', ['po-1']]);
  });
});
