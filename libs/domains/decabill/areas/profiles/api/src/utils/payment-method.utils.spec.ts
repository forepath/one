import { hasUsablePaymentMethod } from './payment-method.utils';

describe('hasUsablePaymentMethod', () => {
  it('needs the customer and the payment method at the provider', () => {
    const both = { stripeCustomerId: 'cus_1', defaultPaymentMethodExternalId: 'pm_1' };

    expect(hasUsablePaymentMethod(both)).toBe(true);
    expect(hasUsablePaymentMethod({ ...both, stripeCustomerId: undefined })).toBe(false);
    expect(hasUsablePaymentMethod({ ...both, defaultPaymentMethodExternalId: undefined })).toBe(false);
  });
});
