import {
  eventTime,
  extractCheckoutSession,
  extractCustomerId,
  extractPaymentIntentLike,
  extractPaymentMethodFromSession,
  extractPaymentMethodId,
  mapPaymentIntentUpdate,
  minorToMajor,
  resolveCheckoutSessionStatus,
  upperCurrency,
} from './stripe-webhook.utils';

describe('stripe-webhook.utils', () => {
  it.each([
    ['checkout.session.completed', 'succeeded'],
    ['checkout.session.async_payment_succeeded', 'succeeded'],
    ['checkout.session.async_payment_failed', 'failed'],
    ['checkout.session.expired', 'canceled'],
    ['invoice.paid', null],
  ])('reads %s', (type, status) => {
    expect(resolveCheckoutSessionStatus(type)).toBe(status);
  });

  it('leaves missing amounts, currencies and times out', () => {
    expect([minorToMajor(1500, 'jpy'), minorToMajor(null, 'eur')]).toEqual([1500, undefined]);
    expect([upperCurrency(' eur '), upperCurrency('')]).toEqual(['EUR', undefined]);
    expect([eventTime({ created: 1 }), eventTime({})]).toEqual([new Date(1000), undefined]);
  });

  it('reads objects with and without their envelope', () => {
    expect(extractCheckoutSession({ object: { id: 'cs_1' } })).toEqual({ id: 'cs_1' });
    expect(extractCheckoutSession({ id: 'cs_1' })).toEqual({ id: 'cs_1' });
    expect(extractPaymentIntentLike({ object: { id: 'pi_1' } })).toEqual({ id: 'pi_1' });
    expect([extractCheckoutSession(null), extractPaymentIntentLike('x')]).toEqual([null, null]);
  });

  it('reads ids of plain and expanded objects', () => {
    expect([extractCustomerId('cus_1'), extractCustomerId({ id: 'cus_1' }), extractCustomerId(null)]).toEqual([
      'cus_1',
      'cus_1',
      undefined,
    ]);
    expect([extractPaymentMethodId('pm_1'), extractPaymentMethodId({ id: 'pm_1' })]).toEqual(['pm_1', 'pm_1']);
    expect(
      extractPaymentMethodFromSession({ id: 'cs_1', payment_intent: 'pi_1', setup_intent: { payment_method: 'pm_2' } }),
    ).toBe('pm_2');
    expect(extractPaymentMethodFromSession({ id: 'cs_1', setup_intent: 'seti_1' })).toBeUndefined();
  });

  it('reads only payments without the customer that name their invoice', () => {
    const object = { id: 'pi_1', amount: 500, currency: 'eur', metadata: { mode: 'auto', invoiceId: 'inv-1' } };

    expect(mapPaymentIntentUpdate({ type: 'payment_intent.payment_failed', data: { object } })).toMatchObject({
      invoiceId: 'inv-1',
      status: 'failed',
      amountPaid: undefined,
    });
    expect(mapPaymentIntentUpdate({ type: 'payment_intent.canceled', data: { object } })?.status).toBe('canceled');
    expect(mapPaymentIntentUpdate({ type: 'payment_intent.created', data: { object } })).toBeNull();
    expect(
      mapPaymentIntentUpdate({
        type: 'payment_intent.succeeded',
        data: { object: { ...object, metadata: { mode: 'auto' } } },
      }),
    ).toBeNull();
  });
});
