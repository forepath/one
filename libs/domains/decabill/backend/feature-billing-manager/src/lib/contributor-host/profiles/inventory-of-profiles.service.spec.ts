import { InventoryOfProfilesService } from './inventory-of-profiles.service';
import { inTenant, rowsByTable } from './testing/records.testing';

describe('InventoryOfProfilesService', () => {
  it('counts borrowed things and the articles of a supplier', async () => {
    const query = jest.fn(
      rowsByTable({ billing_inventory_lendings: [{ open: '2' }], billing_inventory_articles: [{ total: '6' }] }),
    );
    const service = new InventoryOfProfilesService({ query } as never);

    await expect(inTenant(() => service.countForCustomer({ userId: 'u1' }))).resolves.toEqual({ openLendings: 2 });
    await expect(inTenant(() => service.countForEmployee({ userId: 'u2' }))).resolves.toEqual({ openLendings: 2 });
    await expect(inTenant(() => service.countForSupplier('s1'))).resolves.toEqual({ articles: 6 });
    expect(query).toHaveBeenLastCalledWith(expect.any(String), ['s1', 'acme']);
  });
});
