import { TAX_CURRENCY_SETTINGS } from '../constants/tax-currency.settings';

import { OssThresholdLedgersRepository } from './oss-threshold-ledgers.repository';

describe('OssThresholdLedgersRepository', () => {
  const mockRepository = {
    findOne: jest.fn(),
    create: jest.fn((dto) => dto),
    save: jest.fn(async (entity) => ({ id: 'ledger-1', ...entity })),
    manager: {
      query: jest.fn(),
      transaction: jest.fn(),
    },
  };
  const repository = new OssThresholdLedgersRepository(mockRepository as never, TAX_CURRENCY_SETTINGS.values);

  beforeEach(() => {
    jest.clearAllMocks();
    delete process.env.BILLING_OSS_THRESHOLD_EUR;
  });

  it('returns existing ledger when present', async () => {
    const existing = { id: 'ledger-1', tenantId: 'unified', calendarYear: 2026 };

    mockRepository.findOne.mockResolvedValue(existing);

    await expect(repository.getOrCreate('unified', 2026)).resolves.toBe(existing);
    expect(mockRepository.create).not.toHaveBeenCalled();
  });

  it('creates ledger with default threshold', async () => {
    mockRepository.findOne.mockResolvedValue(null);

    const created = await repository.getOrCreate('unified', 2026);

    expect(mockRepository.create).toHaveBeenCalledWith({
      tenantId: 'unified',
      calendarYear: 2026,
      crossBorderB2cNetTotal: 0,
      thresholdEur: 10_000,
    });
    expect(created).toEqual(expect.objectContaining({ tenantId: 'unified', thresholdEur: 10_000 }));
  });

  it('creates ledger with env threshold override', async () => {
    process.env.BILLING_OSS_THRESHOLD_EUR = '12500';
    mockRepository.findOne.mockResolvedValue(null);

    await repository.getOrCreate('unified', 2026);

    expect(mockRepository.create).toHaveBeenCalledWith(expect.objectContaining({ thresholdEur: 12_500 }));
  });

  it('falls back to default threshold for invalid env values', async () => {
    process.env.BILLING_OSS_THRESHOLD_EUR = 'not-a-number';
    mockRepository.findOne.mockResolvedValue(null);

    await repository.getOrCreate('unified', 2026);

    expect(mockRepository.create).toHaveBeenCalledWith(expect.objectContaining({ thresholdEur: 10_000 }));
  });

  it('save delegates to typeorm repository', async () => {
    const entity = { id: 'ledger-1' } as never;

    await expect(repository.save(entity)).resolves.toEqual({ id: 'ledger-1' });
    expect(mockRepository.save).toHaveBeenCalledWith(entity);
  });

  describe('pending (unconverted) amounts', () => {
    it('finds the latest EUR rate on or before the date regardless of age', async () => {
      mockRepository.manager.query.mockResolvedValue([{ rate: '1.0850', rate_date: '2025-12-31' }]);

      await expect(repository.findEurRate('usd', '2026-07-01')).resolves.toEqual({
        rate: 1.085,
        rateDate: '2025-12-31',
      });
      expect(mockRepository.manager.query.mock.calls[0][0]).not.toContain('14');
      expect(mockRepository.manager.query.mock.calls[0][1]).toEqual(['usd', '2026-07-01']);
    });

    it('returns null without any rate', async () => {
      mockRepository.manager.query.mockResolvedValue([]);

      await expect(repository.findEurRate('XYZ', '2026-07-01')).resolves.toBeNull();
    });

    it('reports whether a parked amount was reduced', async () => {
      mockRepository.manager.query.mockResolvedValueOnce([{ id: 'p-1' }]).mockResolvedValueOnce([]);

      await expect(repository.reducePending('unified', 'inv-1', 50)).resolves.toBe(true);

      mockRepository.manager.query.mockResolvedValueOnce([]);

      await expect(repository.reducePending('unified', 'inv-2', 50)).resolves.toBe(false);
    });

    it('applies a parked amount only when it could claim the row', async () => {
      const manager = { query: jest.fn() };

      mockRepository.manager.transaction.mockImplementation(async (fn: (m: typeof manager) => unknown) => fn(manager));
      manager.query
        .mockResolvedValueOnce([{ id: 'p-1' }])
        .mockResolvedValueOnce([{ total: '600.0000', threshold_eur: '10000', threshold_exceeded_at: null }]);

      await expect(repository.applyPending('unified', 'p-1', 2026, 100)).resolves.toEqual({
        previous: 500,
        next: 600,
        thresholdEur: 10_000,
        thresholdExceededAt: null,
      });

      manager.query.mockReset().mockResolvedValueOnce([]);

      await expect(repository.applyPending('unified', 'p-1', 2026, 100)).resolves.toBeNull();
      expect(manager.query).toHaveBeenCalledTimes(1);
    });
  });
});
