import { Logger } from '@nestjs/common';

import { InvoiceStatus } from '../../constants/invoice-status.constants';
import { SHIPPING_ADJUSTMENT_KIND, SHIPPING_LINE_KIND } from '../constants/shipping.constants';

import { SubscriptionShippingService } from './subscription-shipping.service';

describe('SubscriptionShippingService', () => {
  const plan: any = {
    id: 'plan-1',
    name: 'Router',
    taxCategory: 'standard',
    inventoryArticles: [
      { articleId: 'router', quantity: 2 },
      { articleId: 'cable', quantity: 1 },
      { articleId: 'gone', quantity: 0 },
    ],
  };
  const subscription: any = {
    id: 'sub-1',
    number: 'SUB-1',
    userId: 'user-1',
    currency: 'EUR',
    deliveryAddress: { country: 'DE' },
  };
  const quote = { status: 'charged', net: 4.9, zoneName: 'EU', zoneId: 'zone', rateId: 'rate' };
  const quotes = { quote: jest.fn(), assertShippable: jest.fn() };
  const positions: any = {
    findBySourceRef: jest.fn(),
    deleteUnbilled: jest.fn(),
    createUniqueBySourceRef: jest.fn(),
  };
  const audit = { log: jest.fn() };
  const invoices = { findById: jest.fn() };
  const refund = { applyArticleOrderWithdrawalCredit: jest.fn() };
  const service = new SubscriptionShippingService(
    {
      getRepository: () => ({
        find: async () => [
          { id: 'router', weightKg: '1.5' },
          { id: 'cable', weightKg: '0.2' },
        ],
      }),
    } as never,
    quotes as never,
    {
      pricesIn: async () =>
        new Map([
          ['router', 50],
          ['cable', 5],
        ]),
    } as never,
    positions,
    audit as never,
    { resolve: async () => 'USD' } as never,
    invoices as never,
    refund as never,
  );

  beforeEach(() => {
    jest.resetAllMocks();
    jest.spyOn(Logger.prototype, 'error').mockImplementation();
    quotes.quote.mockResolvedValue(quote);
    positions.createUniqueBySourceRef.mockResolvedValue({ created: true });
  });

  it('quotes the weight and shop value of all articles of the plan', async () => {
    await expect(service.quoteForPlan(plan, 'EUR', 'DE')).resolves.toBe(quote);
    expect(quotes.quote).toHaveBeenCalledWith({
      currency: 'EUR',
      country: 'DE',
      weightKg: expect.closeTo(3.2, 5),
      goodsNet: 105,
    });
    await service.assertShippable('user-1', plan, 'US');
    expect(quotes.quote).toHaveBeenLastCalledWith(expect.objectContaining({ currency: 'USD', country: 'US' }));
    expect(quotes.assertShippable).toHaveBeenCalledWith(quote);
  });

  it('charges the shipping once per subscription on the next invoice', async () => {
    await service.chargeOnce(subscription, plan);
    expect(positions.createUniqueBySourceRef).toHaveBeenCalledWith(
      expect.objectContaining({
        subscriptionId: 'sub-1',
        userId: 'user-1',
        adjustmentNet: '4.9000',
        adjustmentKind: SHIPPING_ADJUSTMENT_KIND,
        sourceRef: expect.stringContaining('sub-1'),
      }),
    );
    expect(audit.log).toHaveBeenCalledTimes(1);

    // The activation ran again.
    positions.createUniqueBySourceRef.mockResolvedValue({ created: false });
    await service.chargeOnce(subscription, plan);
    expect(audit.log).toHaveBeenCalledTimes(1);
  });

  it('charges nothing without goods, for free shipping, or without a rate (reported)', async () => {
    await service.chargeOnce(subscription, { ...plan, inventoryArticles: [] });
    expect(quotes.quote).not.toHaveBeenCalled();
    quotes.quote.mockResolvedValue({ ...quote, status: 'free', net: 0 });
    await service.chargeOnce(subscription, plan);
    expect(audit.log).not.toHaveBeenCalled();
    quotes.quote.mockResolvedValue({ status: 'unavailable', net: 0, message: 'No zone', reason: 'no_zone' });
    await service.chargeOnce(subscription, plan);
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ process: 'shipping.subscription_unquoted' }));
    expect(positions.createUniqueBySourceRef).not.toHaveBeenCalled();
  });

  it('a failing quote does not stop the activation', async () => {
    quotes.quote.mockRejectedValue(new Error('no rates'));
    await expect(service.chargeOnce(subscription, plan)).resolves.toBeUndefined();
  });

  describe('withdrawal', () => {
    const withdraw = async () => await service.refundOnWithdrawal(subscription, plan, new Date('2027-01-05'));

    it('drops a shipping charge that was not invoiced yet', async () => {
      positions.findBySourceRef.mockResolvedValue({ id: 'position-1', invoiceRefId: null });
      await withdraw();
      expect(positions.deleteUnbilled).toHaveBeenCalledWith('position-1');
      expect(refund.applyArticleOrderWithdrawalCredit).not.toHaveBeenCalled();
    });

    it('credits only the shipping line of this subscription', async () => {
      const invoice = { id: 'inv-1', status: InvoiceStatus.PAID };

      positions.findBySourceRef.mockResolvedValue({ invoiceRefId: 'inv-1', description: 'Shipping: Router' });
      invoices.findById.mockResolvedValue(invoice);
      await withdraw();

      const [credit] = refund.applyArticleOrderWithdrawalCredit.mock.calls[0];
      const line = { lineKind: SHIPPING_LINE_KIND, servicePlanId: 'plan-1', description: 'Shipping: Router' };

      expect(credit).toMatchObject({ invoice, orderId: 'sub-1', subject: 'subscription_shipping' });
      expect(
        [
          line,
          { ...line, lineKind: null },
          { ...line, servicePlanId: 'plan-2' },
          { ...line, description: 'Shipping: Phone' },
        ].map(credit.lineFilter),
      ).toEqual([true, false, false, false]);
    });

    it.each([InvoiceStatus.VOID, InvoiceStatus.CREDITED, InvoiceStatus.DRAFT])(
      'gives nothing back for a %s invoice',
      async (status) => {
        positions.findBySourceRef.mockResolvedValue({ invoiceRefId: 'inv-1' });
        invoices.findById.mockResolvedValue({ status });
        await withdraw();
        expect(refund.applyArticleOrderWithdrawalCredit).not.toHaveBeenCalled();
      },
    );

    it('does nothing when no shipping was charged, and reports a failure', async () => {
      positions.findBySourceRef.mockResolvedValue(null);
      await withdraw();
      expect(audit.log).not.toHaveBeenCalled();
      positions.findBySourceRef.mockRejectedValue(new Error('database'));
      await withdraw();
      expect(audit.log).toHaveBeenCalledWith(
        expect.objectContaining({ process: 'subscription.withdraw.shipping_refund_failed', level: 'error' }),
      );
    });
  });
});
