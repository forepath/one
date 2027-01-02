import { TAX_CURRENCY_SETTINGS } from '../constants/tax-currency.settings';

import { OssThresholdService } from './oss-threshold.service';

describe('OssThresholdService', () => {
  const ledgersRepository = {
    getOrCreate: jest.fn(),
    save: jest.fn(),
    adjustTotal: jest.fn(),
    markThresholdExceeded: jest.fn(),
    findEurRate: jest.fn(),
    addPending: jest.fn(),
    reducePending: jest.fn(),
    listPending: jest.fn(),
    applyPending: jest.fn(),
  };
  const events = {
    publish: jest.fn(),
  };
  const service = new OssThresholdService(ledgersRepository as never, events as never, TAX_CURRENCY_SETTINGS.values);

  beforeEach(() => {
    jest.clearAllMocks();
    delete process.env.BILLING_OSS_REGISTERED;
    ledgersRepository.getOrCreate.mockResolvedValue({
      tenantId: 'unified',
      calendarYear: 2026,
      crossBorderB2cNetTotal: 0,
      thresholdEur: 10_000,
      thresholdExceededAt: null,
    });
    ledgersRepository.save.mockImplementation(async (row) => row);
    ledgersRepository.listPending.mockResolvedValue([]);
    ledgersRepository.reducePending.mockResolvedValue(false);
  });

  it('forces destination VAT when BILLING_OSS_REGISTERED is true', async () => {
    process.env.BILLING_OSS_REGISTERED = 'true';

    await expect(service.getDecision()).resolves.toEqual(
      expect.objectContaining({
        ossDestinationApplies: true,
        registeredOverride: true,
        thresholdExceeded: true,
      }),
    );
    expect(ledgersRepository.getOrCreate).not.toHaveBeenCalled();
  });

  it('keeps home VAT while under threshold', async () => {
    ledgersRepository.getOrCreate.mockResolvedValue({
      tenantId: 'unified',
      calendarYear: 2026,
      crossBorderB2cNetTotal: 2500,
      thresholdEur: 10_000,
      thresholdExceededAt: null,
    });

    await expect(service.getDecision({ at: new Date('2026-06-01T00:00:00Z') })).resolves.toEqual(
      expect.objectContaining({
        ossDestinationApplies: false,
        crossBorderB2cNetTotal: 2500,
        thresholdExceeded: false,
        registeredOverride: false,
      }),
    );
  });

  it('records net atomically and publishes once when crossing the threshold', async () => {
    ledgersRepository.adjustTotal.mockResolvedValue({
      previous: 9500,
      next: 10100,
      thresholdEur: 10_000,
      thresholdExceededAt: null,
    });
    ledgersRepository.markThresholdExceeded.mockResolvedValue(true);

    const decision = await service.recordCrossBorderB2cNet({
      netAmount: 600,
      at: new Date('2026-07-01T00:00:00Z'),
    });

    expect(ledgersRepository.adjustTotal).toHaveBeenCalledWith(expect.any(String), 2026, 600);
    expect(decision).toEqual(
      expect.objectContaining({
        ossDestinationApplies: true,
        crossBorderB2cNetTotal: 10100,
        thresholdExceeded: true,
      }),
    );
    expect(events.publish).toHaveBeenCalledWith(
      'oss.threshold_exceeded',
      expect.objectContaining({
        calendarYear: 2026,
        crossBorderB2cNetTotal: 10100,
        thresholdEur: 10_000,
      }),
    );
  });

  it('does not re-publish when another issuance already marked the threshold', async () => {
    ledgersRepository.adjustTotal.mockResolvedValue({
      previous: 9900,
      next: 10100,
      thresholdEur: 10_000,
      thresholdExceededAt: null,
    });
    ledgersRepository.markThresholdExceeded.mockResolvedValue(false);

    await service.recordCrossBorderB2cNet({ netAmount: 200, at: new Date('2026-07-01T00:00:00Z') });

    expect(events.publish).not.toHaveBeenCalled();
  });

  it('does not re-publish when already exceeded', async () => {
    ledgersRepository.adjustTotal.mockResolvedValue({
      previous: 12_000,
      next: 12_100,
      thresholdEur: 10_000,
      thresholdExceededAt: new Date('2026-03-01T00:00:00Z'),
    });

    await service.recordCrossBorderB2cNet({ netAmount: 100, at: new Date('2026-07-01T00:00:00Z') });

    expect(events.publish).not.toHaveBeenCalled();
    expect(ledgersRepository.markThresholdExceeded).not.toHaveBeenCalled();
  });

  it('takes voided / credited cross-border sales back out of the year total', async () => {
    ledgersRepository.adjustTotal.mockResolvedValue({
      previous: 500,
      next: 400,
      thresholdEur: 10_000,
      thresholdExceededAt: null,
    });

    await service.reverseCrossBorderB2cNet({ netAmount: 100, at: new Date('2026-07-01T00:00:00Z') });

    expect(ledgersRepository.adjustTotal).toHaveBeenCalledWith(expect.any(String), 2026, -100);
  });

  describe('foreign currencies (legal EUR threshold)', () => {
    const at = new Date('2026-07-01T10:00:00Z');

    beforeEach(() => {
      ledgersRepository.adjustTotal.mockResolvedValue({
        previous: 0,
        next: 500,
        thresholdEur: 10_000,
        thresholdExceededAt: null,
      });
    });

    it('converts the net amount to EUR at the issue date', async () => {
      ledgersRepository.findEurRate.mockResolvedValue({ rate: 1.25, rateDate: '2026-06-30' });

      await service.recordCrossBorderB2cNet({ netAmount: 625, currency: 'usd', invoiceId: 'inv-1', at });

      expect(ledgersRepository.findEurRate).toHaveBeenCalledWith('USD', '2026-07-01');
      expect(ledgersRepository.adjustTotal).toHaveBeenCalledWith(expect.any(String), 2026, 500);
      expect(ledgersRepository.addPending).not.toHaveBeenCalled();
    });

    it('keeps EUR amounts unconverted', async () => {
      await service.recordCrossBorderB2cNet({ netAmount: 100, currency: 'EUR', invoiceId: 'inv-1', at });

      expect(ledgersRepository.findEurRate).not.toHaveBeenCalled();
      expect(ledgersRepository.adjustTotal).toHaveBeenCalledWith(expect.any(String), 2026, 100);
    });

    it('uses an old rate rather than none', async () => {
      ledgersRepository.findEurRate.mockResolvedValue({ rate: 2, rateDate: '2026-01-02' });

      await service.recordCrossBorderB2cNet({ netAmount: 100, currency: 'CHF', invoiceId: 'inv-1', at });

      expect(ledgersRepository.adjustTotal).toHaveBeenCalledWith(expect.any(String), 2026, 50);
    });

    it('parks the amount per invoice when no rate exists and reports it as pending', async () => {
      ledgersRepository.findEurRate.mockResolvedValue(null);
      ledgersRepository.listPending.mockResolvedValue([
        { id: 'p-1', calendarYear: 2026, invoiceId: 'inv-1', currency: 'XYZ', amount: 300, onDate: '2026-07-01' },
      ]);

      const decision = await service.recordCrossBorderB2cNet({
        netAmount: 300,
        currency: 'XYZ',
        invoiceId: 'inv-1',
        at,
      });

      expect(ledgersRepository.adjustTotal).not.toHaveBeenCalled();
      expect(ledgersRepository.addPending).toHaveBeenCalledWith(
        expect.objectContaining({ invoiceId: 'inv-1', currency: 'XYZ', amount: 300, onDate: '2026-07-01' }),
      );
      expect(decision.pendingUnconverted).toEqual([{ currency: 'XYZ', amount: 300 }]);
    });

    it('catches up parked amounts once a rate exists and publishes a crossing', async () => {
      ledgersRepository.listPending.mockResolvedValue([
        { id: 'p-1', calendarYear: 2026, invoiceId: 'inv-1', currency: 'USD', amount: 1200, onDate: '2026-07-01' },
      ]);
      ledgersRepository.findEurRate.mockResolvedValue({ rate: 1.2, rateDate: '2026-07-01' });
      ledgersRepository.applyPending.mockResolvedValue({
        previous: 9500,
        next: 10_500,
        thresholdEur: 10_000,
        thresholdExceededAt: null,
      });
      ledgersRepository.markThresholdExceeded.mockResolvedValue(true);

      const decision = await service.getDecision({ at });

      expect(ledgersRepository.applyPending).toHaveBeenCalledWith(expect.any(String), 'p-1', 2026, 1000);
      expect(events.publish).toHaveBeenCalledWith('oss.threshold_exceeded', expect.anything());
      expect(decision.pendingUnconverted).toEqual([]);
    });

    it('reverses at the original issue date so add and reversal cancel out', async () => {
      ledgersRepository.findEurRate.mockResolvedValue({ rate: 1.25, rateDate: '2026-06-30' });

      await service.reverseCrossBorderB2cNet({ netAmount: 625, currency: 'USD', invoiceId: 'inv-1', at });

      expect(ledgersRepository.reducePending).toHaveBeenCalledWith(expect.any(String), 'inv-1', 625);
      expect(ledgersRepository.findEurRate).toHaveBeenCalledWith('USD', '2026-07-01');
      expect(ledgersRepository.adjustTotal).toHaveBeenCalledWith(expect.any(String), 2026, -500);
    });

    it('reduces a still parked amount instead of the EUR total', async () => {
      ledgersRepository.reducePending.mockResolvedValue(true);

      await service.reverseCrossBorderB2cNet({ netAmount: 100, currency: 'XYZ', invoiceId: 'inv-1', at });

      expect(ledgersRepository.adjustTotal).not.toHaveBeenCalled();
      expect(ledgersRepository.findEurRate).not.toHaveBeenCalled();
    });

    it('parks a reversal as a negative amount when the rate is gone', async () => {
      ledgersRepository.findEurRate.mockResolvedValue(null);

      await service.reverseCrossBorderB2cNet({ netAmount: 100, currency: 'XYZ', invoiceId: 'inv-1', at });

      expect(ledgersRepository.adjustTotal).not.toHaveBeenCalled();
      expect(ledgersRepository.addPending).toHaveBeenCalledWith(expect.objectContaining({ amount: -100 }));
    });
  });
});
