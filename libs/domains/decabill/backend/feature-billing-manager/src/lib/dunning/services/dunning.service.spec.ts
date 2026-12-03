import { EurLimitService } from '../../services/eur-limit.service';

import { DunningService } from './dunning.service';

/** Currency handling of the EUR limits / charges (the notice flow itself is covered by the e2e runs). */
describe('DunningService EUR limits and charges', () => {
  const fx = { findRate: jest.fn() };
  const build = (withLimits = true): DunningService =>
    new (DunningService as unknown as new (...args: unknown[]) => DunningService)(
      ...Array.from({ length: 17 }, () => ({})),
      undefined,
      withLimits ? new EurLimitService(fx as never) : undefined,
    );
  const helpers = (service: DunningService) =>
    service as unknown as {
      balanceInEur(invoice: { balanceDue: number; currency: string }): Promise<number>;
      eurChargeIn(
        eurAmount: number,
        invoice: { id: string; currency: string },
        noticeDate: string,
        manager: unknown,
        label: string,
      ): Promise<number>;
    };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('compares EUR balances with DUNNING_MIN_AMOUNT as they are', async () => {
    await expect(helpers(build()).balanceInEur({ balanceDue: 25, currency: 'EUR' })).resolves.toBe(25);
    expect(fx.findRate).not.toHaveBeenCalled();
  });

  it("converts foreign-currency balances to EUR at today's rate for DUNNING_MIN_AMOUNT", async () => {
    fx.findRate.mockResolvedValue({ rate: 1.25, rateDate: '2026-12-01', source: 'ecb' });

    await expect(helpers(build()).balanceInEur({ balanceDue: 25, currency: 'USD' })).resolves.toBe(20);
  });

  it('compares unconverted when no rate exists (dunning is not skipped)', async () => {
    fx.findRate.mockResolvedValue(null);

    await expect(helpers(build()).balanceInEur({ balanceDue: 25, currency: 'USD' })).resolves.toBe(25);
  });

  it('charges EUR fees unchanged on EUR invoices', async () => {
    await expect(
      helpers(build()).eurChargeIn(40, { id: 'i', currency: 'EUR' }, '2026-12-01', {}, 'flat fee'),
    ).resolves.toBe(40);
  });

  it('converts the EUR flat fee into the invoice currency at the notice date', async () => {
    fx.findRate.mockResolvedValue({ rate: 1.0836, rateDate: '2026-11-30', source: 'ecb' });
    const manager = {};

    await expect(
      helpers(build()).eurChargeIn(40, { id: 'i', currency: 'USD' }, '2026-12-01', manager, 'flat fee'),
    ).resolves.toBe(43.34);
    expect(fx.findRate).toHaveBeenCalledWith('USD', '2026-12-01', 'EUR', manager);
  });

  it('leaves a EUR charge out when the invoice currency has no rate', async () => {
    fx.findRate.mockResolvedValue(null);

    await expect(
      helpers(build()).eurChargeIn(5, { id: 'i', currency: 'USD' }, '2026-12-01', {}, 'cost reimbursement'),
    ).resolves.toBe(0);
    await expect(
      helpers(build(false)).eurChargeIn(5, { id: 'i', currency: 'USD' }, '2026-12-01', {}, 'cost reimbursement'),
    ).resolves.toBe(0);
  });
});
