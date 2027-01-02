import { PaymentLimitsService } from './payment-limits.service';

describe('PaymentLimitsService', () => {
  afterEach(() => delete process.env['BILLING_MIN_CHECKOUT_PAYMENT_AMOUNT']);

  it('reads the setting every time, so that a change applies at once', () => {
    const limits = new PaymentLimitsService();

    expect(limits.minCheckoutPayment()).toBe(1);
    process.env['BILLING_MIN_CHECKOUT_PAYMENT_AMOUNT'] = '2.5';
    expect(limits.minCheckoutPayment()).toBe(2.5);
  });
});
