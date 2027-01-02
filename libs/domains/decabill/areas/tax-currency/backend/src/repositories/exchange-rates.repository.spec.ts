import { ExchangeRatesRepository } from './exchange-rates.repository';

describe('ExchangeRatesRepository', () => {
  const builder = {
    orderBy: jest.fn().mockReturnThis(),
    addOrderBy: jest.fn().mockReturnThis(),
    take: jest.fn().mockReturnThis(),
    skip: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    getManyAndCount: jest.fn(),
  };
  const table = {
    find: jest.fn(),
    findOneOrFail: jest.fn(),
    query: jest.fn(),
    createQueryBuilder: jest.fn(() => builder),
  };
  const repository = new ExchangeRatesRepository(table as never);

  beforeEach(() => jest.clearAllMocks());

  it('prefers the manual rate of the latest day, not of an older one', async () => {
    const ecb = { rateDate: '2026-03-06', source: 'ecb' };
    const manual = { rateDate: '2026-03-06', source: 'manual' };
    const older = { rateDate: '2026-03-05', source: 'manual' };

    table.find
      .mockResolvedValueOnce([ecb, manual, older])
      .mockResolvedValueOnce([ecb, older])
      .mockResolvedValueOnce([]);

    await expect(repository.findLatest('USD', '2026-03-08')).resolves.toBe(manual);
    await expect(repository.findLatest('USD', '2026-03-08')).resolves.toBe(ecb);
    await expect(repository.findLatest('USD', '2026-03-08')).resolves.toBeNull();
  });

  it('reads in the transaction of the caller', async () => {
    const find = jest.fn().mockResolvedValue([]);

    await repository.findLatest('USD', '2026-03-08', { getRepository: () => ({ find }) } as never);
    expect(find).toHaveBeenCalled();
    expect(table.find).not.toHaveBeenCalled();
  });

  it('lists the current rates as numbers', async () => {
    table.query.mockResolvedValue([{ currency: 'USD', rate: '1.08000000', rate_date: '2026-03-06' }]);

    await expect(repository.listCurrent('2026-03-08')).resolves.toEqual([
      { currency: 'USD', rate: 1.08, rateDate: '2026-03-06' },
    ]);
    expect(table.query).toHaveBeenCalledWith(expect.stringContaining('- 14'), ['2026-03-08']);
  });

  it('filters the list only by what is given', async () => {
    builder.getManyAndCount.mockResolvedValue([[{ id: 'r1' }], 1]);

    await expect(repository.listPage({ limit: 50, offset: 0, search: ' ' })).resolves.toEqual({
      items: [{ id: 'r1' }],
      total: 1,
    });
    expect(builder.andWhere).not.toHaveBeenCalled();

    await repository.listPage({
      currency: 'usd',
      from: '2026-01-01',
      to: '2026-02-01',
      search: '10%',
      limit: 5,
      offset: 10,
    });
    expect(builder.andWhere).toHaveBeenCalledWith('r.currency = :currency', { currency: 'USD' });
    expect(builder.andWhere).toHaveBeenCalledTimes(4);
    expect(builder.skip).toHaveBeenLastCalledWith(10);

    // The search itself: wildcards are typed text, and only real codes widen it
    const where = { where: jest.fn().mockReturnThis(), orWhere: jest.fn().mockReturnThis() };

    await repository.listPage({ search: '10%', searchCodes: ['USD', 'x'], limit: 5, offset: 0 });
    builder.andWhere.mock.calls.at(-1)?.[0].whereFactory(where);
    expect(where.where).toHaveBeenCalledWith('r.currency ILIKE :like', { like: '%10\\%%' });
    expect(where.orWhere).toHaveBeenCalledWith('r.currency IN (:...codes)', { codes: ['USD'] });
  });

  it('replaces the manual rate of a day', async () => {
    table.findOneOrFail.mockResolvedValue({ id: 'r1' });

    await expect(repository.saveManual('USD', '2026-03-06', 1.1, 'admin')).resolves.toEqual({ id: 'r1' });
    expect(table.query).toHaveBeenCalledWith(
      expect.stringContaining('ON CONFLICT (currency, rate_date, source) DO UPDATE'),
      ['USD', '2026-03-06', 1.1, 'admin'],
    );
  });

  it('stores every fetched rate', async () => {
    await repository.saveEcb([
      { currency: 'USD', date: '2026-03-06', rate: 1.08 },
      { currency: 'GBP', date: '2026-03-06', rate: 0.8412 },
    ]);

    expect(table.query).toHaveBeenCalledTimes(2);
    expect(table.query).toHaveBeenCalledWith(expect.stringContaining("'ecb'"), ['GBP', '2026-03-06', 0.8412]);
  });

  it.each([
    [[{ latest: '2026-03-06' }], true],
    [[{ latest: null }], false],
  ])('knows whether rates were fetched before (%j)', async (rows, expected) => {
    table.query.mockResolvedValue(rows);

    await expect(repository.hasEcbRates()).resolves.toBe(expected);
  });
});
