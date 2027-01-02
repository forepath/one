import { CATALOG_PRICE_TARGET_TYPES, CatalogPriceTargetType } from '@decabill/tax-currency-api';
import { In } from 'typeorm';

import { CatalogPriceEntity } from '../entities/catalog-price.entity';

import { CatalogPricesRepository } from './catalog-prices.repository';

describe('CatalogPricesRepository', () => {
  const createTable = () => ({
    find: jest.fn().mockResolvedValue([]),
    findOne: jest.fn().mockResolvedValue(null),
    findOneOrFail: jest.fn().mockResolvedValue({ currency: 'USD', amount: '9.5000' }),
    delete: jest.fn().mockResolvedValue({ affected: 1 }),
    manager: { query: jest.fn().mockResolvedValue([{ '?column?': 1 }]) },
  });
  const target = CatalogPriceTargetType.ADDON;
  let table: ReturnType<typeof createTable>;
  let repository: CatalogPricesRepository;

  beforeEach(() => {
    table = createTable();
    repository = new CatalogPricesRepository(table as never);
  });

  it('reads the prices of one item by currency', async () => {
    await repository.listForTarget(target, 'a-1');

    expect(table.find).toHaveBeenCalledWith({
      where: { targetType: 'addon', targetId: 'a-1' },
      order: { currency: 'ASC' },
    });
  });

  it('reads many items with one query, and none without items', async () => {
    await expect(repository.listForTargets(target, [])).resolves.toEqual([]);
    expect(table.find).not.toHaveBeenCalled();

    await repository.listForTargets(target, ['a-1', 'a-1', 'a-2'], 'USD');

    expect(table.find).toHaveBeenCalledWith({
      where: { targetType: 'addon', targetId: In(['a-1', 'a-2']), currency: 'USD' },
      order: { currency: 'ASC' },
    });
  });

  it('inserts or replaces a price and returns the stored row', async () => {
    await expect(repository.upsert('acme', target, 'a-1', 'USD', 9.5)).resolves.toMatchObject({ amount: '9.5000' });

    const [sql, parameters] = table.manager.query.mock.calls[0];

    expect(sql).toContain('ON CONFLICT (target_type, target_id, currency)');
    expect(parameters).toEqual(['acme', 'addon', 'a-1', 'USD', 9.5]);
  });

  it('works in the transaction of the caller', async () => {
    const inTransaction = createTable();
    const manager = { query: jest.fn().mockResolvedValue([]), getRepository: jest.fn(() => inTransaction) };

    await repository.findOne(target, 'a-1', 'USD', manager as never);
    await repository.upsert('acme', target, 'a-1', 'USD', 9.5, manager as never);
    await repository.deleteForTarget(target, 'a-1', manager as never);

    expect(manager.getRepository).toHaveBeenCalledWith(CatalogPriceEntity);
    expect(manager.query).toHaveBeenCalledTimes(1);
    expect(inTransaction.delete).toHaveBeenCalledWith({ targetType: 'addon', targetId: 'a-1' });
    expect(table.delete).not.toHaveBeenCalled();
    expect(table.manager.query).not.toHaveBeenCalled();
  });

  it('tells whether a price was removed', async () => {
    await expect(repository.deleteOne(target, 'a-1', 'USD')).resolves.toBe(true);

    table.delete.mockResolvedValue({ affected: 0 });

    await expect(repository.deleteOne(target, 'a-1', 'USD')).resolves.toBe(false);
  });

  it.each(CATALOG_PRICE_TARGET_TYPES)('checks the tenant of a target of the type %s', async (type) => {
    await expect(repository.targetBelongsToTenant(type, 'id-1', 'acme')).resolves.toBe(true);

    const [sql, parameters] = table.manager.query.mock.calls[0];

    expect(sql).toMatch(/tenant_id = \$2/);
    expect(sql).toMatch(/id = \$1/);
    expect(parameters).toEqual(['id-1', 'acme']);

    table.manager.query.mockResolvedValue([]);

    await expect(repository.targetBelongsToTenant(type, 'id-1', 'other')).resolves.toBe(false);
  });
});
