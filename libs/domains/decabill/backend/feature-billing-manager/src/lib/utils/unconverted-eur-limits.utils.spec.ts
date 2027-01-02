import { unconvertedEurLimits as limits } from './unconverted-eur-limits.utils';

describe('unconvertedEurLimits', () => {
  it('compares amounts as they are', async () => {
    await expect(limits.toEurForComparison(1.2, 'USD')).resolves.toBe(1.2);
    await expect(limits.meetsMinCheckoutPayment(1, 'USD')).resolves.toBe(true);
    await expect(limits.meetsMinCheckoutPayment(0.99, 'USD')).resolves.toBe(false);
    expect(limits.meetsMinCheckoutPaymentSync(0.99, 'EUR')).toBe(false);
    await expect(limits.minCheckoutPaymentIn('USD')).resolves.toBe(1);
  });

  it('has fees in EUR only', async () => {
    await expect(limits.eurToCurrency(40, 'EUR', '2026-12-01')).resolves.toBe(40);
    await expect(limits.eurToCurrency(40, 'USD', '2026-12-01')).resolves.toBeNull();
  });
});
