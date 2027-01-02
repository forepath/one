import type { PaymentProcessor } from '@forepath/decabill/backend/util-contributor-host';

import { PaymentProcessorFactory } from './payment-processor.factory';

describe('PaymentProcessorFactory', () => {
  it('registers and resolves processors', () => {
    const factory = new PaymentProcessorFactory();
    const processor: PaymentProcessor = {
      getType: () => 'stripe',
      getDisplayName: () => 'Stripe',
      supportsAutoPayment: () => true,
      createCheckoutSession: jest.fn(),
      createSetupSession: jest.fn(),
      chargeOffSession: jest.fn(),
      verifyWebhookSignature: jest.fn(),
      parseWebhookEvent: jest.fn(),
      mapWebhookToPaymentUpdate: jest.fn(),
      mapWebhookToSetupUpdate: jest.fn(),
      refundPayment: jest.fn(),
    };

    factory.registerProcessor(processor);

    expect(factory.getProcessor('stripe')).toBe(processor);
    expect(factory.getRegisteredTypes()).toEqual(['stripe']);
  });

  it('takes what contributors bring, unless a package of the older variable has the same type', () => {
    const factory = new PaymentProcessorFactory();
    const processor = (name: string): PaymentProcessor =>
      ({ getType: () => 'acme', getDisplayName: () => name }) as unknown as PaymentProcessor;
    const first = processor('First');

    factory.contribute(first);
    factory.contribute(processor('Second'));

    expect(factory.getProcessor('acme')).toBe(first);
  });
});
