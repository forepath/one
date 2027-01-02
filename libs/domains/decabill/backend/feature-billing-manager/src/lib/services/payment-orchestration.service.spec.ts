import type { PaymentProcessor } from '@forepath/decabill/backend/util-contributor-host';
import { runWithTenantId } from '@forepath/shared/backend';
import { BadRequestException } from '@nestjs/common';

import { AutoPaymentStatus } from '../constants/auto-payment-status.constants';
import { InvoiceStatus } from '../constants/invoice-status.constants';
import { PaymentAttemptStatus } from '../entities/payment-attempt.entity';
import { PaymentProcessorFactory } from '../payment-processors/payment-processor.factory';

import { EurLimitService } from './eur-limit.service';
import { PaymentOrchestrationService } from './payment-orchestration.service';

describe('PaymentOrchestrationService', () => {
  const originalTenantFrontendUrls = process.env['TENANT_FRONTEND_URLS'];
  const originalBillingFrontendUrl = process.env['BILLING_FRONTEND_URL'];
  const invoicesRepository = {
    findByIdAndSubscriptionId: jest.fn(),
    findById: jest.fn(),
    findByIdForUser: jest.fn(),
    update: jest.fn(),
  };
  const paymentAttemptsRepository = {
    create: jest.fn(),
    findByExternalId: jest.fn(),
    update: jest.fn(),
  };
  const paymentWebhookEventsRepository = {
    exists: jest.fn(),
    create: jest.fn(),
  };
  const customerProfilesRepository = {
    findByUserId: jest.fn(),
  };
  const tenants = {
    getFrontendUrlForTenant: (tenantId: string) =>
      tenantId === 'acme' ? 'https://billing.acme.com' : 'http://localhost:4202',
  };
  const auditLog = {
    log: jest.fn(),
  };
  const billingNotificationPublisher = {
    publishPayment: jest.fn(),
    publishInvoice: jest.fn(),
    publishSubscription: jest.fn(),
    publish: jest.fn(),
  };
  const billingEmailPublisher = {
    publishPaymentSucceeded: jest.fn(),
    publishPaymentFailed: jest.fn(),
    resolveCheckoutEmail: jest.fn(),
  };
  let processor: jest.Mocked<PaymentProcessor>;
  let factory: PaymentProcessorFactory;
  let service: PaymentOrchestrationService;
  let autoBillingService: {
    attachPaymentMethod: jest.Mock;
    onAutoPaymentSucceeded: jest.Mock;
    onAutoPaymentFailed: jest.Mock;
    onCheckoutPaymentMethodCaptured: jest.Mock;
  };
  const customerTrustScoreService = {
    triggerRecomputeForUser: jest.fn(),
  };
  const documentSettlementService = {
    apply: jest.fn(),
    listForDocument: jest.fn(),
  };

  beforeEach(() => {
    jest.resetAllMocks();
    delete process.env['TENANT_FRONTEND_URLS'];
    delete process.env['BILLING_FRONTEND_URL'];
    documentSettlementService.listForDocument.mockResolvedValue([]);
    processor = {
      getType: jest.fn().mockReturnValue('stripe'),
      getDisplayName: jest.fn().mockReturnValue('Stripe'),
      supportsAutoPayment: jest.fn().mockReturnValue(true),
      createCheckoutSession: jest.fn(),
      createSetupSession: jest.fn(),
      chargeOffSession: jest.fn(),
      verifyWebhookSignature: jest.fn(),
      parseWebhookEvent: jest.fn(),
      mapWebhookToPaymentUpdate: jest.fn(),
      mapWebhookToSetupUpdate: jest.fn(),
      refundPayment: jest.fn(),
    };
    factory = new PaymentProcessorFactory();
    factory.registerProcessor(processor);
    autoBillingService = {
      attachPaymentMethod: jest.fn(),
      onAutoPaymentSucceeded: jest.fn(),
      onAutoPaymentFailed: jest.fn(),
      onCheckoutPaymentMethodCaptured: jest.fn(),
    };
    service = new PaymentOrchestrationService(
      invoicesRepository as never,
      paymentAttemptsRepository as never,
      paymentWebhookEventsRepository as never,
      customerProfilesRepository as never,
      factory,
      auditLog as never,
      tenants as never,
      billingNotificationPublisher as never,
      billingNotificationPublisher as never,
      billingEmailPublisher as never,
      autoBillingService as never,
      customerTrustScoreService as never,
      documentSettlementService as never,
    );
  });

  afterEach(() => {
    if (originalTenantFrontendUrls === undefined) {
      delete process.env['TENANT_FRONTEND_URLS'];
    } else {
      process.env['TENANT_FRONTEND_URLS'] = originalTenantFrontendUrls;
    }

    if (originalBillingFrontendUrl === undefined) {
      delete process.env['BILLING_FRONTEND_URL'];
    } else {
      process.env['BILLING_FRONTEND_URL'] = originalBillingFrontendUrl;
    }
  });

  describe('initiatePayment', () => {
    it('blocks manual payment while auto-billing is retrying', async () => {
      invoicesRepository.findByIdAndSubscriptionId.mockResolvedValue({
        id: 'inv-1',
        subscriptionId: 'sub-1',
        userId: 'user-1',
        status: InvoiceStatus.ISSUED,
        balanceDue: 99.5,
        currency: 'EUR',
        autoPaymentStatus: AutoPaymentStatus.RETRYING,
      });

      await expect(service.initiatePayment('inv-1', 'sub-1', 'user-1')).rejects.toBeInstanceOf(BadRequestException);
      expect(processor.createCheckoutSession).not.toHaveBeenCalled();
    });

    it('rejects payment when balance is below the minimum checkout amount', async () => {
      invoicesRepository.findByIdAndSubscriptionId.mockResolvedValue({
        id: 'inv-1',
        subscriptionId: 'sub-1',
        userId: 'user-1',
        status: InvoiceStatus.ISSUED,
        balanceDue: 0.5,
        currency: 'EUR',
      });

      await expect(service.initiatePayment('inv-1', 'sub-1', 'user-1')).rejects.toThrow(
        /Payment is only available for amounts of 1.00 or more/,
      );
      expect(processor.createCheckoutSession).not.toHaveBeenCalled();
    });

    it("compares foreign-currency balances with the EUR minimum at today's rate", async () => {
      const fx = { findRate: jest.fn().mockResolvedValue({ rate: 1.5, rateDate: '2026-12-01', source: 'ecb' }) };
      const withLimits = new PaymentOrchestrationService(
        invoicesRepository as never,
        paymentAttemptsRepository as never,
        paymentWebhookEventsRepository as never,
        customerProfilesRepository as never,
        factory,
        auditLog as never,
        tenants as never,
        billingNotificationPublisher as never,
        billingNotificationPublisher as never,
        billingEmailPublisher as never,
        autoBillingService as never,
        customerTrustScoreService as never,
        documentSettlementService as never,
        undefined,
        new EurLimitService(fx as never),
      );

      invoicesRepository.findByIdAndSubscriptionId.mockResolvedValue({
        id: 'inv-1',
        subscriptionId: 'sub-1',
        userId: 'user-1',
        status: InvoiceStatus.ISSUED,
        balanceDue: 1.2,
        currency: 'USD',
      });

      await expect(withLimits.initiatePayment('inv-1', 'sub-1', 'user-1')).rejects.toThrow(
        /Payment is only available for amounts of 1.50 USD or more/,
      );
      expect(processor.createCheckoutSession).not.toHaveBeenCalled();
    });

    it('rejects Stripe checkouts below the Stripe minimum of the invoice currency (in its decimals)', async () => {
      invoicesRepository.findByIdAndSubscriptionId.mockResolvedValue({
        id: 'inv-1',
        subscriptionId: 'sub-1',
        userId: 'user-1',
        status: InvoiceStatus.ISSUED,
        // Passes the (unconverted) EUR minimum of 1, but Stripe needs JPY 50.
        balanceDue: 45,
        currency: 'JPY',
        paymentProcessor: 'stripe',
      });

      await expect(service.initiatePayment('inv-1', 'sub-1', 'user-1')).rejects.toThrow(
        'Payment is only available for amounts of 50 JPY or more',
      );
      expect(processor.createCheckoutSession).not.toHaveBeenCalled();
    });

    it('creates checkout session and payment attempt', async () => {
      invoicesRepository.findByIdAndSubscriptionId.mockResolvedValue({
        id: 'inv-1',
        subscriptionId: 'sub-1',
        userId: 'user-1',
        status: InvoiceStatus.ISSUED,
        balanceDue: 99.5,
        currency: 'EUR',
        invoiceNumber: 'INV-1',
        paymentProcessor: 'stripe',
      });
      customerProfilesRepository.findByUserId.mockResolvedValue({
        email: 'user@example.com',
        stripeCustomerId: 'cus_1',
      });
      billingEmailPublisher.resolveCheckoutEmail.mockResolvedValue('user@example.com');
      processor.createCheckoutSession.mockResolvedValue({
        checkoutUrl: 'https://checkout.stripe.com/pay',
        externalId: 'cs_1',
      });
      paymentAttemptsRepository.create.mockResolvedValue({ id: 'attempt-1' });
      invoicesRepository.update.mockResolvedValue({});

      const result = await service.initiatePayment('inv-1', 'sub-1', 'user-1');

      expect(result.checkoutUrl).toBe('https://checkout.stripe.com/pay');
      expect(paymentAttemptsRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          invoiceId: 'inv-1',
          processor: 'stripe',
          externalId: 'cs_1',
          status: PaymentAttemptStatus.PENDING,
        }),
      );
    });

    it('rejects payment for wrong user', async () => {
      invoicesRepository.findByIdAndSubscriptionId.mockResolvedValue({
        id: 'inv-1',
        userId: 'other-user',
        status: InvoiceStatus.ISSUED,
        balanceDue: 10,
      });

      await expect(service.initiatePayment('inv-1', 'sub-1', 'user-1')).rejects.toBeInstanceOf(BadRequestException);
    });

    it('uses tenant-specific stripe return urls', async () => {
      invoicesRepository.findByIdAndSubscriptionId.mockResolvedValue({
        id: 'inv-1',
        subscriptionId: 'sub-1',
        userId: 'user-1',
        status: InvoiceStatus.ISSUED,
        balanceDue: 99.5,
        currency: 'EUR',
        invoiceNumber: 'INV-1',
        paymentProcessor: 'stripe',
      });
      customerProfilesRepository.findByUserId.mockResolvedValue({
        email: 'user@example.com',
        stripeCustomerId: 'cus_1',
      });
      processor.createCheckoutSession.mockResolvedValue({
        checkoutUrl: 'https://checkout.stripe.com/pay',
        externalId: 'cs_1',
      });
      paymentAttemptsRepository.create.mockResolvedValue({ id: 'attempt-1' });
      invoicesRepository.update.mockResolvedValue({});

      billingEmailPublisher.resolveCheckoutEmail.mockResolvedValue('user@example.com');
      await runWithTenantId('acme', () => service.initiatePayment('inv-1', 'sub-1', 'user-1'));

      expect(processor.createCheckoutSession).toHaveBeenCalledWith(
        expect.objectContaining({
          successUrl: 'https://billing.acme.com/invoices?payment=success&subscriptionId=sub-1&invoiceRefId=inv-1',
          cancelUrl: 'https://billing.acme.com/invoices?payment=cancel&subscriptionId=sub-1&invoiceRefId=inv-1',
          metadata: expect.objectContaining({ tenantId: 'acme' }),
          customerEmail: 'user@example.com',
        }),
      );
      expect(billingEmailPublisher.resolveCheckoutEmail).toHaveBeenCalledWith(
        expect.objectContaining({ stripeCustomerId: 'cus_1' }),
      );
    });
  });

  describe('initiatePaymentForUser', () => {
    it('creates checkout session for manual invoice without subscription', async () => {
      invoicesRepository.findByIdForUser.mockResolvedValue({
        id: 'inv-manual',
        subscriptionId: null,
        userId: 'user-1',
        status: InvoiceStatus.ISSUED,
        balanceDue: 50,
        currency: 'EUR',
        invoiceNumber: 'INV-M-1',
        paymentProcessor: 'stripe',
      });
      customerProfilesRepository.findByUserId.mockResolvedValue({
        email: 'user@example.com',
        stripeCustomerId: 'cus_1',
      });
      processor.createCheckoutSession.mockResolvedValue({
        checkoutUrl: 'https://checkout.stripe.com/manual',
        externalId: 'cs_manual',
      });
      paymentAttemptsRepository.create.mockResolvedValue({ id: 'attempt-1' });
      invoicesRepository.update.mockResolvedValue({});

      const result = await service.initiatePaymentForUser('inv-manual', 'user-1');

      expect(result.checkoutUrl).toBe('https://checkout.stripe.com/manual');
      expect(processor.createCheckoutSession).toHaveBeenCalledWith(
        expect.objectContaining({
          invoiceId: 'inv-manual',
          metadata: expect.objectContaining({ subscriptionId: '', invoiceId: 'inv-manual' }),
        }),
      );
    });
  });

  describe('handleWebhook', () => {
    it('records the paid amount as a settlement and publishes invoice.paid when settled', async () => {
      processor.verifyWebhookSignature.mockReturnValue(true);
      processor.parseWebhookEvent.mockReturnValue({
        eventId: 'evt_1',
        type: 'checkout.session.completed',
        data: {},
      });
      processor.mapWebhookToPaymentUpdate.mockResolvedValue({
        invoiceId: 'inv-1',
        externalId: 'cs_1',
        status: 'succeeded',
        amountPaid: 119,
        occurredAt: new Date('2026-11-20T10:00:00Z'),
        paymentIntentId: 'pi_1',
        tenantId: 'default',
      });
      paymentWebhookEventsRepository.exists.mockResolvedValue(false);
      paymentWebhookEventsRepository.create.mockResolvedValue({});
      invoicesRepository.findById.mockResolvedValue({
        id: 'inv-1',
        userId: 'user-1',
        status: InvoiceStatus.ISSUED,
        balanceDue: 119,
        currency: 'EUR',
      });
      paymentAttemptsRepository.findByExternalId.mockResolvedValue({ id: 'attempt-1' });
      paymentAttemptsRepository.update.mockResolvedValue({});
      documentSettlementService.apply.mockResolvedValue({
        created: true,
        becameSettled: true,
        settlement: { id: 'set-1' },
        document: { id: 'inv-1', userId: 'user-1', status: InvoiceStatus.PAID, balanceDue: 0 },
      });

      await service.handleWebhook('stripe', Buffer.from('{}'), 'sig');

      expect(documentSettlementService.apply).toHaveBeenCalledWith(
        expect.objectContaining({
          documentId: 'inv-1',
          type: 'payment',
          amount: 119,
          sourceRef: 'stripe:cs_1',
          externalId: 'pi_1',
          occurredAt: new Date('2026-11-20T10:00:00Z'),
          paymentAttemptId: 'attempt-1',
        }),
      );
      expect(billingNotificationPublisher.publishInvoice).toHaveBeenCalledWith('invoice.paid', expect.anything());
      expect(paymentWebhookEventsRepository.create).toHaveBeenCalled();
    });

    describe('payment already settled by the processor sync (late webhook)', () => {
      const arrange = (settlements: Array<Record<string, unknown>>) => {
        processor.verifyWebhookSignature.mockReturnValue(true);
        processor.parseWebhookEvent.mockReturnValue({
          eventId: 'evt_late',
          type: 'checkout.session.completed',
          data: {},
        });
        processor.mapWebhookToPaymentUpdate.mockResolvedValue({
          invoiceId: 'inv-1',
          externalId: 'cs_1',
          status: 'succeeded',
          amountPaid: 119,
          paymentIntentId: 'pi_1',
          tenantId: 'default',
        });
        paymentWebhookEventsRepository.exists.mockResolvedValue(false);
        paymentWebhookEventsRepository.create.mockResolvedValue({});
        invoicesRepository.findById.mockResolvedValue({
          id: 'inv-1',
          userId: 'user-1',
          status: InvoiceStatus.PAID,
          balanceDue: 0,
          currency: 'EUR',
        });
        paymentAttemptsRepository.findByExternalId.mockResolvedValue({ id: 'attempt-1' });
        paymentAttemptsRepository.update.mockResolvedValue({});
        documentSettlementService.listForDocument.mockResolvedValue(settlements);
        documentSettlementService.apply.mockResolvedValue({
          created: true,
          becameSettled: false,
          settlement: { id: 'set-2' },
          document: { id: 'inv-1', userId: 'user-1', status: InvoiceStatus.PAID, balanceDue: -119 },
        });
      };

      it('does not settle again or publish payment.succeeded / invoice.paid a second time', async () => {
        arrange([
          { id: 'set-sync', type: 'payment', source: 'bank_match', externalId: 'pi_1', reversesSettlementId: null },
        ]);

        await service.handleWebhook('stripe', Buffer.from('{}'), 'sig');

        expect(documentSettlementService.apply).not.toHaveBeenCalled();
        expect(billingNotificationPublisher.publishPayment).not.toHaveBeenCalledWith(
          'payment.succeeded',
          expect.anything(),
          expect.anything(),
        );
        expect(billingNotificationPublisher.publishInvoice).not.toHaveBeenCalledWith('invoice.paid', expect.anything());
        // The attempt still completes and the event is recorded (no endless processor retries).
        expect(paymentAttemptsRepository.update).toHaveBeenCalledWith('attempt-1', expect.anything());
        expect(paymentWebhookEventsRepository.create).toHaveBeenCalled();
      });

      it('settles when the sync settlement was reversed (bank unmatch)', async () => {
        arrange([
          { id: 'set-sync', type: 'payment', source: 'bank_match', externalId: 'pi_1', reversesSettlementId: null },
          {
            id: 'set-rev',
            type: 'payment_reversal',
            source: 'bank_match',
            externalId: 'pi_1',
            reversesSettlementId: 'set-sync',
          },
        ]);

        await service.handleWebhook('stripe', Buffer.from('{}'), 'sig');

        expect(documentSettlementService.apply).toHaveBeenCalledWith(expect.objectContaining({ externalId: 'pi_1' }));
      });
    });

    it('does not publish invoice.paid for a partial payment', async () => {
      processor.verifyWebhookSignature.mockReturnValue(true);
      processor.parseWebhookEvent.mockReturnValue({ eventId: 'evt_2', type: 'checkout.session.completed', data: {} });
      processor.mapWebhookToPaymentUpdate.mockResolvedValue({
        invoiceId: 'inv-1',
        externalId: 'cs_2',
        status: 'succeeded',
        amountPaid: 50,
        tenantId: 'default',
      });
      paymentWebhookEventsRepository.exists.mockResolvedValue(false);
      invoicesRepository.findById.mockResolvedValue({
        id: 'inv-1',
        userId: 'user-1',
        status: InvoiceStatus.ISSUED,
        balanceDue: 119,
        currency: 'EUR',
      });
      paymentAttemptsRepository.findByExternalId.mockResolvedValue(null);
      documentSettlementService.apply.mockResolvedValue({
        created: true,
        becameSettled: false,
        settlement: { id: 'set-2' },
        document: { id: 'inv-1', userId: 'user-1', status: InvoiceStatus.PARTIALLY_PAID, balanceDue: 69 },
      });

      await service.handleWebhook('stripe', Buffer.from('{}'), 'sig');

      expect(documentSettlementService.apply).toHaveBeenCalledWith(expect.objectContaining({ amount: 50 }));
      expect(billingNotificationPublisher.publishPayment).toHaveBeenCalledWith(
        'payment.succeeded',
        expect.anything(),
        expect.anything(),
      );
      expect(billingNotificationPublisher.publishInvoice).not.toHaveBeenCalledWith('invoice.paid', expect.anything());
    });

    it('does not record the webhook event when processing fails (processor retry stays possible)', async () => {
      processor.verifyWebhookSignature.mockReturnValue(true);
      processor.parseWebhookEvent.mockReturnValue({ eventId: 'evt_3', type: 'checkout.session.completed', data: {} });
      processor.mapWebhookToPaymentUpdate.mockResolvedValue({
        invoiceId: 'inv-1',
        externalId: 'cs_3',
        status: 'succeeded',
        tenantId: 'default',
      });
      paymentWebhookEventsRepository.exists.mockResolvedValue(false);
      invoicesRepository.findById.mockResolvedValue({
        id: 'inv-1',
        userId: 'user-1',
        status: InvoiceStatus.ISSUED,
        balanceDue: 10,
        currency: 'EUR',
      });
      paymentAttemptsRepository.findByExternalId.mockResolvedValue(null);
      documentSettlementService.apply.mockRejectedValue(new Error('db down'));

      await expect(service.handleWebhook('stripe', Buffer.from('{}'), 'sig')).rejects.toThrow('db down');
      expect(paymentWebhookEventsRepository.create).not.toHaveBeenCalled();
    });

    it('never settles a voided invoice (logs for a manual refund)', async () => {
      processor.verifyWebhookSignature.mockReturnValue(true);
      processor.parseWebhookEvent.mockReturnValue({ eventId: 'evt_4', type: 'checkout.session.completed', data: {} });
      processor.mapWebhookToPaymentUpdate.mockResolvedValue({
        invoiceId: 'inv-1',
        externalId: 'cs_4',
        status: 'succeeded',
        amountPaid: 10,
        tenantId: 'default',
      });
      paymentWebhookEventsRepository.exists.mockResolvedValue(false);
      invoicesRepository.findById.mockResolvedValue({
        id: 'inv-1',
        userId: 'user-1',
        status: InvoiceStatus.VOID,
        balanceDue: 0,
        currency: 'EUR',
      });
      paymentAttemptsRepository.findByExternalId.mockResolvedValue(null);

      await service.handleWebhook('stripe', Buffer.from('{}'), 'sig');

      expect(documentSettlementService.apply).not.toHaveBeenCalled();
      expect(auditLog.log).toHaveBeenCalledWith(expect.objectContaining({ level: 'warn' }));
    });

    it('does not apply a payment whose currency differs from the invoice currency', async () => {
      processor.verifyWebhookSignature.mockReturnValue(true);
      processor.parseWebhookEvent.mockReturnValue({ eventId: 'evt_cur', type: 'checkout.session.completed', data: {} });
      processor.mapWebhookToPaymentUpdate.mockResolvedValue({
        invoiceId: 'inv-1',
        externalId: 'cs_cur',
        status: 'succeeded',
        amountPaid: 119,
        currency: 'USD',
        tenantId: 'default',
      });
      paymentWebhookEventsRepository.exists.mockResolvedValue(false);
      invoicesRepository.findById.mockResolvedValue({
        id: 'inv-1',
        userId: 'user-1',
        status: InvoiceStatus.ISSUED,
        balanceDue: 119,
        currency: 'EUR',
      });
      paymentAttemptsRepository.findByExternalId.mockResolvedValue({ id: 'attempt-1' });

      await service.handleWebhook('stripe', Buffer.from('{}'), 'sig');

      expect(documentSettlementService.apply).not.toHaveBeenCalled();
      expect(paymentAttemptsRepository.update).not.toHaveBeenCalled();
      expect(auditLog.log).toHaveBeenCalledWith(
        expect.objectContaining({
          level: 'warn',
          message: expect.stringContaining('differs from invoice currency EUR'),
        }),
      );
    });

    it('applies a payment in the invoice currency (case-insensitive)', async () => {
      processor.verifyWebhookSignature.mockReturnValue(true);
      processor.parseWebhookEvent.mockReturnValue({ eventId: 'evt_jpy', type: 'checkout.session.completed', data: {} });
      processor.mapWebhookToPaymentUpdate.mockResolvedValue({
        invoiceId: 'inv-1',
        externalId: 'cs_jpy',
        status: 'succeeded',
        amountPaid: 1500,
        currency: 'JPY',
        tenantId: 'default',
      });
      paymentWebhookEventsRepository.exists.mockResolvedValue(false);
      invoicesRepository.findById.mockResolvedValue({
        id: 'inv-1',
        userId: 'user-1',
        status: InvoiceStatus.ISSUED,
        balanceDue: 1500,
        currency: 'jpy',
      });
      paymentAttemptsRepository.findByExternalId.mockResolvedValue(null);
      documentSettlementService.apply.mockResolvedValue({ created: false, becameSettled: false, document: null });

      await service.handleWebhook('stripe', Buffer.from('{}'), 'sig');

      expect(documentSettlementService.apply).toHaveBeenCalledWith(
        expect.objectContaining({ amount: 1500, currency: 'jpy' }),
      );
    });

    it('skips duplicate webhook events', async () => {
      processor.verifyWebhookSignature.mockReturnValue(true);
      processor.parseWebhookEvent.mockReturnValue({ eventId: 'evt_1', type: 'x', data: {} });
      paymentWebhookEventsRepository.exists.mockResolvedValue(true);

      await service.handleWebhook('stripe', '{}', 'sig');

      expect(paymentWebhookEventsRepository.create).not.toHaveBeenCalled();
    });

    it('rejects invalid signature', async () => {
      processor.verifyWebhookSignature.mockReturnValue(false);

      await expect(service.handleWebhook('stripe', '{}', undefined)).rejects.toBeInstanceOf(BadRequestException);
    });

    it('marks payment attempt canceled on canceled checkout session', async () => {
      processor.verifyWebhookSignature.mockReturnValue(true);
      processor.parseWebhookEvent.mockReturnValue({
        eventId: 'evt_2',
        type: 'checkout.session.expired',
        data: {},
      });
      processor.mapWebhookToPaymentUpdate.mockResolvedValue({
        invoiceId: 'inv-1',
        externalId: 'cs_1',
        status: 'canceled',
        tenantId: 'default',
      });
      paymentWebhookEventsRepository.exists.mockResolvedValue(false);
      paymentWebhookEventsRepository.create.mockResolvedValue({});
      invoicesRepository.findById.mockResolvedValue({ id: 'inv-1', userId: 'user-1' });
      paymentAttemptsRepository.findByExternalId.mockResolvedValue({ id: 'attempt-1' });
      paymentAttemptsRepository.update.mockResolvedValue({});

      await service.handleWebhook('stripe', Buffer.from('{}'), 'sig');

      expect(paymentAttemptsRepository.update).toHaveBeenCalledWith('attempt-1', {
        status: PaymentAttemptStatus.CANCELED,
      });
      expect(invoicesRepository.update).not.toHaveBeenCalled();
    });

    it('marks payment attempt failed on async payment failure', async () => {
      processor.verifyWebhookSignature.mockReturnValue(true);
      processor.parseWebhookEvent.mockReturnValue({
        eventId: 'evt_3',
        type: 'checkout.session.async_payment_failed',
        data: {},
      });
      processor.mapWebhookToPaymentUpdate.mockResolvedValue({
        invoiceId: 'inv-1',
        externalId: 'cs_1',
        status: 'failed',
        tenantId: 'default',
      });
      paymentWebhookEventsRepository.exists.mockResolvedValue(false);
      paymentWebhookEventsRepository.create.mockResolvedValue({});
      invoicesRepository.findById.mockResolvedValue({ id: 'inv-1', userId: 'user-1' });
      paymentAttemptsRepository.findByExternalId.mockResolvedValue({ id: 'attempt-1' });
      paymentAttemptsRepository.update.mockResolvedValue({});

      await service.handleWebhook('stripe', Buffer.from('{}'), 'sig');

      expect(paymentAttemptsRepository.update).toHaveBeenCalledWith('attempt-1', {
        status: PaymentAttemptStatus.FAILED,
      });
      expect(invoicesRepository.update).not.toHaveBeenCalled();
    });

    it('ignores webhook updates without tenantId metadata', async () => {
      processor.verifyWebhookSignature.mockReturnValue(true);
      processor.parseWebhookEvent.mockReturnValue({
        eventId: 'evt_missing_tenant',
        type: 'checkout.session.completed',
        data: {},
      });
      processor.mapWebhookToPaymentUpdate.mockResolvedValue({
        invoiceId: 'inv-1',
        externalId: 'cs_1',
        status: 'succeeded',
      });
      paymentWebhookEventsRepository.exists.mockResolvedValue(false);
      paymentWebhookEventsRepository.create.mockResolvedValue({});

      await service.handleWebhook('stripe', Buffer.from('{}'), 'sig');

      expect(invoicesRepository.update).not.toHaveBeenCalled();
      expect(paymentWebhookEventsRepository.create).toHaveBeenCalled();
    });

    it('skips duplicate success email when invoice is already paid', async () => {
      processor.verifyWebhookSignature.mockReturnValue(true);
      processor.parseWebhookEvent.mockReturnValue({
        eventId: 'evt_dup',
        type: 'checkout.session.completed',
        data: {},
      });
      processor.mapWebhookToPaymentUpdate.mockResolvedValue({
        invoiceId: 'inv-1',
        externalId: 'cs_1',
        status: 'succeeded',
        tenantId: 'default',
        mode: 'checkout',
        paymentMethodExternalId: 'pm_1',
      });
      paymentWebhookEventsRepository.exists.mockResolvedValue(false);
      paymentWebhookEventsRepository.create.mockResolvedValue({});
      invoicesRepository.findById.mockResolvedValue({
        id: 'inv-1',
        userId: 'user-1',
        status: InvoiceStatus.PAID,
      });
      paymentAttemptsRepository.findByExternalId.mockResolvedValue({
        id: 'attempt-1',
        status: PaymentAttemptStatus.SUCCEEDED,
      });
      documentSettlementService.apply.mockResolvedValue({
        created: false,
        becameSettled: false,
        settlement: { id: 'set-1' },
        document: { id: 'inv-1', userId: 'user-1', status: InvoiceStatus.PAID },
      });

      await service.handleWebhook('stripe', Buffer.from('{}'), 'sig');

      expect(invoicesRepository.update).not.toHaveBeenCalled();
      expect(billingEmailPublisher.publishPaymentSucceeded).not.toHaveBeenCalled();
      expect(billingNotificationPublisher.publishPayment).not.toHaveBeenCalled();
    });

    it('skips auto failure handling when invoice is no longer in progress', async () => {
      processor.verifyWebhookSignature.mockReturnValue(true);
      processor.parseWebhookEvent.mockReturnValue({
        eventId: 'evt_fail_dup',
        type: 'payment_intent.payment_failed',
        data: {},
      });
      processor.mapWebhookToPaymentUpdate.mockResolvedValue({
        invoiceId: 'inv-1',
        externalId: 'pi_1',
        status: 'failed',
        tenantId: 'default',
        mode: 'auto',
      });
      paymentWebhookEventsRepository.exists.mockResolvedValue(false);
      paymentWebhookEventsRepository.create.mockResolvedValue({});
      invoicesRepository.findById.mockResolvedValue({
        id: 'inv-1',
        userId: 'user-1',
        autoPaymentStatus: AutoPaymentStatus.RETRYING,
        autoPaymentAttemptCount: 1,
      });
      paymentAttemptsRepository.findByExternalId.mockResolvedValue({ id: 'attempt-1' });
      paymentAttemptsRepository.update.mockResolvedValue({});

      await service.handleWebhook('stripe', Buffer.from('{}'), 'sig');

      expect(paymentAttemptsRepository.update).toHaveBeenCalledWith('attempt-1', {
        status: PaymentAttemptStatus.FAILED,
      });
      expect(autoBillingService.onAutoPaymentFailed).not.toHaveBeenCalled();
    });
  });
});
