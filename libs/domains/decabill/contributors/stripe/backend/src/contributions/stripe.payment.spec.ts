const checkoutSessionsCreate = jest.fn();
const checkoutSessionsRetrieve = jest.fn();
const refundsCreate = jest.fn();
const customersCreate = jest.fn();
const paymentIntentsCreate = jest.fn();
const balanceTransactionsList = jest.fn();
const constructEvent = jest.fn();

jest.mock('stripe', () => ({
  __esModule: true,
  default: jest.fn(() => ({
    checkout: {
      sessions: {
        create: checkoutSessionsCreate,
        retrieve: checkoutSessionsRetrieve,
      },
    },
    customers: { create: customersCreate },
    paymentIntents: { create: paymentIntentsCreate },
    refunds: { create: refundsCreate },
    balanceTransactions: { list: balanceTransactionsList },
    webhooks: { constructEvent },
  })),
}));

import StripeCtor from 'stripe';

import { STRIPE_API_VERSION } from '../constants/stripe.constants';

import { StripePayment } from './stripe.payment';

describe('StripePayment', () => {
  let processor: StripePayment;
  const originalSecretKey = process.env.STRIPE_SECRET_KEY;
  const originalFraudProtection = process.env.STRIPE_CHECKOUT_FRAUD_PROTECTION_ENABLED;

  beforeEach(() => {
    process.env.STRIPE_SECRET_KEY = 'sk_test_example';
    checkoutSessionsCreate.mockReset();
    checkoutSessionsRetrieve.mockReset();
    refundsCreate.mockReset();
    customersCreate.mockReset();
    paymentIntentsCreate.mockReset();
    processor = new StripePayment();
  });

  afterEach(() => {
    if (originalSecretKey === undefined) {
      delete process.env.STRIPE_SECRET_KEY;
    } else {
      process.env.STRIPE_SECRET_KEY = originalSecretKey;
    }

    if (originalFraudProtection === undefined) {
      delete process.env.STRIPE_CHECKOUT_FRAUD_PROTECTION_ENABLED;
    } else {
      process.env.STRIPE_CHECKOUT_FRAUD_PROTECTION_ENABLED = originalFraudProtection;
    }
  });

  it('pins the API version the installed SDK was generated for', () => {
    type StripeModule = { API_VERSION: string; default?: { API_VERSION: string } };
    const actualModule = jest.requireActual<StripeModule>('stripe');

    expect(STRIPE_API_VERSION).toBe((actualModule.default ?? actualModule).API_VERSION);
    expect(StripeCtor).toHaveBeenLastCalledWith('sk_test_example', { apiVersion: STRIPE_API_VERSION });
  });

  const sessionPayload = {
    object: {
      id: 'cs_test',
      client_reference_id: 'inv-1',
      amount_total: 9950,
      metadata: { tenantId: 'forepath', invoiceId: 'inv-1' },
    },
  };
  const checkoutParams = {
    invoiceId: 'inv-1',
    amount: 99.5,
    currency: 'EUR',
    customerEmail: 'customer@example.com',
    successUrl: 'https://billing.example.com/success',
    cancelUrl: 'https://billing.example.com/cancel',
    idempotencyKey: 'pay-inv-1',
    metadata: {
      invoiceId: 'inv-1',
      subscriptionId: 'sub-1',
      userId: 'user-1',
      invoiceNumber: 'INV-001',
      tenantId: 'forepath',
    },
  };

  it('reports auto-payment support', () => {
    expect(processor.supportsAutoPayment()).toBe(true);
  });

  it('checks webhooks with the secret of the endpoint', () => {
    expect(processor.getWebhookSignatureHeader()).toBe('stripe-signature');
    expect(processor.verifyWebhookSignature('{}', 'sig')).toBe(false);

    process.env.STRIPE_WEBHOOK_SECRET = 'whsec_example';
    processor = new StripePayment();
    delete process.env.STRIPE_WEBHOOK_SECRET;

    expect(processor.verifyWebhookSignature('{}', undefined)).toBe(false);
    expect(processor.verifyWebhookSignature(Buffer.from('{}'), 'sig')).toBe(true);
    expect(constructEvent).toHaveBeenLastCalledWith('{}', 'sig', 'whsec_example');
    constructEvent.mockImplementationOnce(() => {
      throw new Error('wrong');
    });
    expect(processor.verifyWebhookSignature('{}', 'sig')).toBe(false);
  });

  it('creates checkout sessions with Radar-driven 3DS when fraud protection is enabled', async () => {
    delete process.env.STRIPE_CHECKOUT_FRAUD_PROTECTION_ENABLED;
    checkoutSessionsCreate.mockResolvedValue({ id: 'cs_test', url: 'https://checkout.stripe.test/cs_test' });

    await processor.createCheckoutSession(checkoutParams);

    expect(checkoutSessionsCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        payment_method_options: {
          card: {
            request_three_d_secure: 'automatic',
          },
        },
      }),
      { idempotencyKey: 'pay-inv-1' },
    );
  });

  it('creates checkout sessions without fraud protection options when disabled', async () => {
    process.env.STRIPE_CHECKOUT_FRAUD_PROTECTION_ENABLED = 'false';
    checkoutSessionsCreate.mockResolvedValue({ id: 'cs_test', url: 'https://checkout.stripe.test/cs_test' });
    processor = new StripePayment();

    await processor.createCheckoutSession(checkoutParams);

    expect(checkoutSessionsCreate).toHaveBeenCalledWith(
      expect.not.objectContaining({
        payment_method_options: expect.anything(),
      }),
      { idempotencyKey: 'pay-inv-1' },
    );
  });

  it('maps checkout.session.completed to succeeded when payment is paid', async () => {
    await expect(
      processor.mapWebhookToPaymentUpdate({
        type: 'checkout.session.completed',
        data: { object: { ...sessionPayload.object, payment_status: 'paid' } },
      }),
    ).resolves.toEqual({
      invoiceId: 'inv-1',
      externalId: 'cs_test',
      status: 'succeeded',
      amountPaid: 99.5,
      tenantId: 'forepath',
      userId: undefined,
      mode: 'checkout',
      paymentMethodExternalId: undefined,
      stripeCustomerId: undefined,
    });
  });

  it('ignores checkout.session.completed while async payment is still unpaid', async () => {
    await expect(
      processor.mapWebhookToPaymentUpdate({
        type: 'checkout.session.completed',
        data: { object: { ...sessionPayload.object, payment_status: 'unpaid' } },
      }),
    ).resolves.toBeNull();
  });

  it('maps checkout.session.async_payment_succeeded to succeeded', async () => {
    await expect(
      processor.mapWebhookToPaymentUpdate({
        type: 'checkout.session.async_payment_succeeded',
        data: sessionPayload,
      }),
    ).resolves.toEqual({
      invoiceId: 'inv-1',
      externalId: 'cs_test',
      status: 'succeeded',
      amountPaid: 99.5,
      tenantId: 'forepath',
      userId: undefined,
      mode: 'checkout',
      paymentMethodExternalId: undefined,
      stripeCustomerId: undefined,
    });
  });

  it('maps checkout.session.async_payment_failed to failed', async () => {
    await expect(
      processor.mapWebhookToPaymentUpdate({
        type: 'checkout.session.async_payment_failed',
        data: sessionPayload,
      }),
    ).resolves.toEqual({
      invoiceId: 'inv-1',
      externalId: 'cs_test',
      status: 'failed',
      amountPaid: undefined,
      tenantId: 'forepath',
      userId: undefined,
      mode: 'checkout',
      paymentMethodExternalId: undefined,
      stripeCustomerId: undefined,
    });
  });

  it('maps checkout.session.expired to canceled', async () => {
    await expect(
      processor.mapWebhookToPaymentUpdate({
        type: 'checkout.session.expired',
        data: sessionPayload,
      }),
    ).resolves.toEqual({
      invoiceId: 'inv-1',
      externalId: 'cs_test',
      status: 'canceled',
      amountPaid: undefined,
      tenantId: 'forepath',
      userId: undefined,
      mode: 'checkout',
      paymentMethodExternalId: undefined,
      stripeCustomerId: undefined,
    });
  });

  it('maps payment_intent.succeeded for auto charges', async () => {
    await expect(
      processor.mapWebhookToPaymentUpdate({
        type: 'payment_intent.succeeded',
        data: {
          object: {
            id: 'pi_1',
            amount: 5000,
            metadata: { invoiceId: 'inv-1', tenantId: 'forepath', mode: 'auto' },
            payment_method: 'pm_1',
          },
        },
      }),
    ).resolves.toEqual({
      invoiceId: 'inv-1',
      externalId: 'pi_1',
      status: 'succeeded',
      paymentIntentId: 'pi_1',
      occurredAt: undefined,
      amountPaid: 50,
      tenantId: 'forepath',
      userId: undefined,
      mode: 'auto',
      paymentMethodExternalId: 'pm_1',
      stripeCustomerId: undefined,
    });
  });

  it('ignores payment_intent.succeeded for checkout charges', async () => {
    await expect(
      processor.mapWebhookToPaymentUpdate({
        type: 'payment_intent.succeeded',
        data: {
          object: {
            id: 'pi_checkout',
            amount: 5000,
            metadata: { invoiceId: 'inv-1', tenantId: 'forepath', mode: 'checkout' },
            payment_method: 'pm_1',
          },
        },
      }),
    ).resolves.toBeNull();
  });

  it('maps setup checkout.session.completed to setup update', async () => {
    await expect(
      processor.mapWebhookToSetupUpdate({
        type: 'checkout.session.completed',
        data: {
          object: {
            id: 'cs_setup',
            mode: 'setup',
            metadata: { tenantId: 'forepath', userId: 'user-1' },
            customer: 'cus_1',
            setup_intent: { id: 'seti_1', payment_method: 'pm_1' },
          },
        },
      }),
    ).resolves.toEqual({
      externalId: 'cs_setup',
      status: 'succeeded',
      tenantId: 'forepath',
      userId: 'user-1',
      paymentMethodExternalId: 'pm_1',
      stripeCustomerId: 'cus_1',
    });
  });

  it('retrieves expanded setup_intent when webhook sends only the id string', async () => {
    checkoutSessionsRetrieve.mockResolvedValue({
      id: 'cs_setup',
      mode: 'setup',
      metadata: { tenantId: 'forepath', userId: 'user-1' },
      customer: 'cus_1',
      setup_intent: { id: 'seti_1', payment_method: 'pm_expanded' },
    });

    await expect(
      processor.mapWebhookToSetupUpdate({
        type: 'checkout.session.completed',
        data: {
          object: {
            id: 'cs_setup',
            mode: 'setup',
            metadata: { tenantId: 'forepath', userId: 'user-1' },
            customer: 'cus_1',
            setup_intent: 'seti_1',
          },
        },
      }),
    ).resolves.toEqual({
      externalId: 'cs_setup',
      status: 'succeeded',
      tenantId: 'forepath',
      userId: 'user-1',
      paymentMethodExternalId: 'pm_expanded',
      stripeCustomerId: 'cus_1',
    });
    expect(checkoutSessionsRetrieve).toHaveBeenCalledWith('cs_setup', { expand: ['setup_intent'] });
  });

  it('maps setup_intent.succeeded using setup intent metadata', async () => {
    await expect(
      processor.mapWebhookToSetupUpdate({
        type: 'setup_intent.succeeded',
        data: {
          object: {
            id: 'seti_1',
            payment_method: 'pm_1',
            customer: 'cus_1',
            metadata: { tenantId: 'forepath', userId: 'user-1' },
          },
        },
      }),
    ).resolves.toEqual({
      externalId: 'seti_1',
      status: 'succeeded',
      tenantId: 'forepath',
      userId: 'user-1',
      paymentMethodExternalId: 'pm_1',
      stripeCustomerId: 'cus_1',
    });
  });

  it('refunds payment via checkout session payment intent', async () => {
    checkoutSessionsRetrieve.mockResolvedValue({
      payment_intent: { id: 'pi_test' },
    });
    refundsCreate.mockResolvedValue({ id: 're_test' });

    const result = await processor.refundPayment({
      externalCheckoutSessionId: 'cs_test',
      amount: 49.5,
      currency: 'EUR',
      idempotencyKey: 'withdraw-refund-inv-1',
    });

    expect(checkoutSessionsRetrieve).toHaveBeenCalledWith('cs_test', { expand: ['payment_intent'] });
    expect(refundsCreate).toHaveBeenCalledWith(
      { payment_intent: 'pi_test', amount: 4950 },
      { idempotencyKey: 'withdraw-refund-inv-1' },
    );
    expect(result).toEqual({ externalRefundId: 're_test' });
  });

  it('converts inbound amounts with the currency minor units and reports the currency', async () => {
    await expect(
      processor.mapWebhookToPaymentUpdate({
        type: 'checkout.session.completed',
        data: { object: { ...sessionPayload.object, amount_total: 1500, currency: 'jpy', payment_status: 'paid' } },
      }),
    ).resolves.toEqual(expect.objectContaining({ amountPaid: 1500, currency: 'JPY' }));
    await expect(
      processor.mapWebhookToPaymentUpdate({
        type: 'payment_intent.succeeded',
        data: {
          object: {
            id: 'pi_2',
            amount: 5120,
            currency: 'kwd',
            metadata: { invoiceId: 'inv-1', tenantId: 'forepath', mode: 'auto' },
          },
        },
      }),
    ).resolves.toEqual(expect.objectContaining({ amountPaid: 5.12, currency: 'KWD' }));
    await expect(
      processor.mapWebhookToPaymentUpdate({
        type: 'checkout.session.completed',
        data: { object: { ...sessionPayload.object, currency: 'eur', payment_status: 'paid' } },
      }),
    ).resolves.toEqual(expect.objectContaining({ amountPaid: 99.5, currency: 'EUR' }));
  });

  it('charges and refunds in the currency minor units', async () => {
    paymentIntentsCreate.mockResolvedValue({ id: 'pi_3', status: 'succeeded' });
    await processor.chargeOffSession({
      invoiceId: 'inv-1',
      amount: 1500,
      currency: 'JPY',
      stripeCustomerId: 'cus_1',
      paymentMethodExternalId: 'pm_1',
      idempotencyKey: 'auto-inv-1',
      metadata: {},
    } as never);
    expect(paymentIntentsCreate).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 1500, currency: 'jpy' }),
      expect.anything(),
    );

    refundsCreate.mockResolvedValue({ id: 're_2' });
    await processor.refundPayment({
      externalCheckoutSessionId: 'pi_3',
      amount: 5.124,
      currency: 'BHD',
      idempotencyKey: 'refund-1',
    });
    expect(refundsCreate).toHaveBeenCalledWith(
      { payment_intent: 'pi_3', amount: 5120 },
      { idempotencyKey: 'refund-1' },
    );
  });

  it('reads balance transactions in their own currency', async () => {
    balanceTransactionsList.mockResolvedValue({
      has_more: false,
      data: [
        {
          id: 'txn_1',
          type: 'charge',
          reporting_category: 'charge',
          amount: 9950,
          fee: 150,
          net: 9800,
          currency: 'eur',
          created: 1,
          available_on: 2,
          source: 'ch_1',
        },
        {
          id: 'txn_2',
          type: 'charge',
          reporting_category: 'charge',
          amount: 1500,
          fee: 50,
          net: 1450,
          currency: 'jpy',
          created: 1,
          available_on: 2,
          source: 'ch_2',
        },
      ],
    });

    const { items } = await processor.listBalanceTransactions({ limit: 10 });

    expect(items[0]).toEqual(expect.objectContaining({ amount: 99.5, fee: 1.5, net: 98, currency: 'EUR' }));
    expect(items[1]).toEqual(expect.objectContaining({ amount: 1500, fee: 50, net: 1450, currency: 'JPY' }));
  });

  it('throws when checkout session has no payment intent', async () => {
    checkoutSessionsRetrieve.mockResolvedValue({ payment_intent: null });

    await expect(
      processor.refundPayment({
        externalCheckoutSessionId: 'cs_test',
        amount: 10,
        currency: 'EUR',
        idempotencyKey: 'key-1',
      }),
    ).rejects.toThrow('Stripe checkout session has no payment intent');
  });
});
