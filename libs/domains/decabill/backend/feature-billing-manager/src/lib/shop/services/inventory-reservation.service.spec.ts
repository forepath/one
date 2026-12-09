import { ShopStockStatus } from '../constants/shop.constants';

import { describeShortages, InventoryReservationService } from './inventory-reservation.service';

describe('InventoryReservationService', () => {
  const runner = { connect: jest.fn(), query: jest.fn().mockResolvedValue([]), release: jest.fn() };
  const articleQuery = {
    select: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    getMany: jest.fn(),
  };
  const dataSource = {
    query: jest.fn(),
    createQueryRunner: jest.fn(() => runner),
    getRepository: jest.fn(() => ({ createQueryBuilder: () => articleQuery })),
  };
  const service = new InventoryReservationService(dataSource as never);

  beforeEach(() => {
    jest.clearAllMocks();
    runner.query.mockResolvedValue([]);
    articleQuery.getMany.mockResolvedValue([
      { id: 'a1', articleNumber: 'ART-000001', name: 'Router' },
      { id: 'a2', articleNumber: 'ART-000002', name: 'Cable' },
    ]);
  });

  it('computes available = on hand - reserved and keeps three decimals exact', async () => {
    dataSource.query.mockResolvedValue([
      { id: 'a1', minimum_stock: '1.000', allow_backorders: false, on_hand: '10.100', reserved: '3.300' },
    ]);

    const positions = await service.positions(['a1', 'a1']);

    expect(positions.get('a1')).toEqual({
      articleId: 'a1',
      onHand: 10.1,
      reserved: 3.3,
      available: 6.8,
      minimumStock: 1,
      allowBackorders: false,
    });
    expect(dataSource.query).toHaveBeenCalledWith(expect.stringContaining("r.status = 'pending'"), ['default', ['a1']]);
  });

  it('reports shortages below the minimum stock and sums demands of one article', async () => {
    dataSource.query.mockResolvedValue([
      { id: 'a1', minimum_stock: '2', allow_backorders: true, on_hand: '5', reserved: '1' },
      { id: 'a2', minimum_stock: null, allow_backorders: false, on_hand: '3', reserved: '0' },
    ]);

    const shortages = await service.shortages([
      { articleId: 'a1', quantity: 1 },
      { articleId: 'a1', quantity: 1.5 },
      { articleId: 'a2', quantity: 3 },
    ]);

    // a1: 4 available - 2.5 requested = 1.5 < 2 minimum → short; a2: 3 - 3 = 0 >= 0 → fine
    expect(shortages).toHaveLength(1);
    expect(shortages[0]).toEqual(expect.objectContaining({ articleId: 'a1', requested: 2.5, allowBackorders: true }));
    expect(describeShortages(shortages)).toBe('Not enough stock: Router');
  });

  it('treats unknown articles as short without backorders and ignores empty demands', async () => {
    dataSource.query.mockResolvedValue([]);
    articleQuery.getMany.mockResolvedValue([]);

    await expect(service.shortages([{ articleId: 'x', quantity: 0 }])).resolves.toEqual([]);
    await expect(service.shortages([{ articleId: 'x', quantity: 1 }])).resolves.toEqual([
      expect.objectContaining({ articleId: 'x', allowBackorders: false }),
    ]);
  });

  it('maps positions to coarse customer stock states', () => {
    const position = { articleId: 'a1', onHand: 3, reserved: 1, available: 2, minimumStock: 1, allowBackorders: true };

    expect(service.stockStatus(position, 1)).toBe(ShopStockStatus.IN_STOCK);
    expect(service.stockStatus(position, 2)).toBe(ShopStockStatus.BACKORDER);
    expect(service.stockStatus({ ...position, allowBackorders: false }, 2)).toBe(ShopStockStatus.OUT_OF_STOCK);
    expect(service.stockStatus(undefined)).toBe(ShopStockStatus.OUT_OF_STOCK);
  });

  it('sellable quantity is the available stock above the minimum stock, never negative', () => {
    const position = { articleId: 'a1', onHand: 3, reserved: 1, available: 2, minimumStock: 1, allowBackorders: true };

    expect(service.sellableQuantity(position)).toBe(1);
    expect(service.sellableQuantity({ ...position, available: 2.5, minimumStock: 0.25 })).toBe(2.25);
    expect(service.sellableQuantity({ ...position, available: 0, minimumStock: 1 })).toBe(0);
    expect(service.sellableQuantity(undefined)).toBe(0);
    // Ordering exactly the sellable quantity stays in stock, one more does not.
    expect(service.stockStatus(position, service.sellableQuantity(position))).toBe(ShopStockStatus.IN_STOCK);
    expect(service.stockStatus(position, service.sellableQuantity(position) + 1)).toBe(ShopStockStatus.BACKORDER);
  });

  it('holds the tenant lock on one connection and always releases it', async () => {
    runner.query.mockImplementation(async (sql: string) => (sql.includes('pg_try') ? [{ locked: true }] : []));

    await expect(service.withReservationLock(async () => 'done')).resolves.toBe('done');
    await expect(
      service.withReservationLock(async () => {
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');

    expect(runner.query).toHaveBeenCalledWith('SELECT pg_try_advisory_lock(hashtext($1)) AS locked', [
      'decabill.shop.reservation:default',
    ]);
    expect(runner.query).toHaveBeenCalledWith('SELECT pg_advisory_unlock(hashtext($1))', [
      'decabill.shop.reservation:default',
    ]);
    expect(runner.release).toHaveBeenCalledTimes(2);
  });

  it('returns the connection while waiting for the lock and retries', async () => {
    let tries = 0;

    runner.query.mockImplementation(async (sql: string) => {
      if (sql.includes('pg_try')) {
        tries += 1;

        return [{ locked: tries >= 3 }];
      }

      return [];
    });

    await expect(service.withReservationLock(async () => 'late')).resolves.toBe('late');
    expect(runner.release).toHaveBeenCalledTimes(3);
    expect(runner.query).toHaveBeenCalledTimes(4);
  });
});
