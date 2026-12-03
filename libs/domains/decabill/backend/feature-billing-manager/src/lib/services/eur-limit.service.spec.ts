import { EurLimitService } from './eur-limit.service';

describe('EurLimitService', () => {
  const fx = { findRate: jest.fn() };
  let service: EurLimitService;

  beforeEach(() => {
    jest.clearAllMocks();
    delete process.env.BILLING_MIN_CHECKOUT_PAYMENT_AMOUNT;
    service = new EurLimitService(fx as never);
  });

  it('keeps EUR amounts as they are without looking up a rate', async () => {
    await expect(service.meetsMinCheckoutPayment(1, 'EUR')).resolves.toBe(true);
    await expect(service.meetsMinCheckoutPayment(0.99, 'eur')).resolves.toBe(false);
    expect(fx.findRate).not.toHaveBeenCalled();
  });

  it("compares foreign-currency amounts in EUR at today's rate", async () => {
    fx.findRate.mockResolvedValue({ rate: 1.5, rateDate: '2026-12-01', source: 'ecb' });

    // 1.20 USD = 0.80 EUR < 1 EUR
    await expect(service.meetsMinCheckoutPayment(1.2, 'USD')).resolves.toBe(false);
    await expect(service.meetsMinCheckoutPayment(1.5, 'USD')).resolves.toBe(true);
    expect(fx.findRate).toHaveBeenCalledWith('USD', expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), 'EUR');
    // cached for the day
    expect(fx.findRate).toHaveBeenCalledTimes(1);
  });

  it('falls back to the unconverted amount without a rate (never blocks a payment)', async () => {
    fx.findRate.mockResolvedValue(null);

    await expect(service.meetsMinCheckoutPayment(1.2, 'USD')).resolves.toBe(true);
    await expect(service.minCheckoutPaymentIn('USD')).resolves.toBe(1);
  });

  it('expresses the minimum in the document currency, rounded up to cents', async () => {
    fx.findRate.mockResolvedValue({ rate: 1.08345, rateDate: '2026-12-01', source: 'ecb' });

    await expect(service.minCheckoutPaymentIn('USD')).resolves.toBe(1.09);
    await expect(service.minCheckoutPaymentIn('EUR')).resolves.toBe(1);
  });

  it('compares unconverted on a cold cache in the synchronous path and uses the rate once primed', async () => {
    fx.findRate.mockResolvedValue({ rate: 1.5, rateDate: '2026-12-01', source: 'ecb' });

    expect(service.meetsMinCheckoutPaymentSync(1.2, 'USD')).toBe(true);

    await service.prime(['USD', 'EUR', null]);

    expect(service.meetsMinCheckoutPaymentSync(1.2, 'USD')).toBe(false);
  });

  it('rounds the minimum up to the minor units of the currency (JPY whole yen, KWD fils)', async () => {
    process.env['BILLING_MIN_CHECKOUT_PAYMENT_AMOUNT'] = '1';
    fx.findRate.mockResolvedValue({ rate: 173.61, rateDate: '2026-12-01', source: 'ecb' });
    await expect(service.minCheckoutPaymentIn('JPY')).resolves.toBe(174);

    fx.findRate.mockResolvedValue({ rate: 0.33271, rateDate: '2026-12-01', source: 'ecb' });
    await expect(new EurLimitService(fx as never).minCheckoutPaymentIn('KWD')).resolves.toBe(0.333);
    delete process.env['BILLING_MIN_CHECKOUT_PAYMENT_AMOUNT'];
  });

  it('converts EUR fees into whole units for zero-decimal currencies', async () => {
    fx.findRate.mockResolvedValue({ rate: 173.61, rateDate: '2026-11-30', source: 'ecb' });

    await expect(service.eurToCurrency(40, 'JPY', '2026-12-01')).resolves.toBe(6944);
  });

  it('converts a EUR fee into the document currency at the given date', async () => {
    fx.findRate.mockResolvedValue({ rate: 1.0836, rateDate: '2026-11-30', source: 'ecb' });

    await expect(service.eurToCurrency(40, 'USD', '2026-12-01')).resolves.toBe(43.34);
    expect(fx.findRate).toHaveBeenCalledWith('USD', '2026-12-01', 'EUR', undefined);
    await expect(service.eurToCurrency(40, 'EUR', '2026-12-01')).resolves.toBe(40);
  });

  it('returns null for a EUR fee without a rate', async () => {
    fx.findRate.mockResolvedValue(null);

    await expect(service.eurToCurrency(40, 'USD', '2026-12-01')).resolves.toBeNull();
  });

  it('works without the exchange-rate service (unconverted comparisons)', async () => {
    const bare = new EurLimitService();

    await expect(bare.meetsMinCheckoutPayment(1.2, 'USD')).resolves.toBe(true);
    await expect(bare.eurToCurrency(40, 'USD', '2026-12-01')).resolves.toBeNull();
  });
});
