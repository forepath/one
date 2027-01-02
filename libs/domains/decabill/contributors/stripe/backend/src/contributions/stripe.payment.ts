import type {
  ChargeOffSessionParams,
  ChargeOffSessionResult,
  CreateCheckoutSessionParams,
  CheckoutSessionResult,
  CreateSetupSessionParams,
  ListBalanceTransactionsParams,
  SetupSessionResult,
  PaymentProcessor,
  ProcessorBalanceTransaction,
  PaymentStatusUpdate,
  RefundPaymentParams,
  RefundPaymentResult,
  SetupStatusUpdate,
} from '@forepath/decabill/backend/util-contributor-host';
import { Injectable, Logger } from '@nestjs/common';
import StripeCtor from 'stripe';

import { STRIPE_API_VERSION, STRIPE_NAME, STRIPE_PROCESSOR_TYPE } from '../constants/stripe.constants';
import { STRIPE_SETTINGS } from '../constants/stripe.settings';
import type { StripeCheckoutSessionPayload, StripeClient } from '../types/stripe.types';
import {
  buildStripeCheckoutSessionCreateParams,
  buildStripeSetupSessionCreateParams,
  fromStripeAmount,
  toStripeAmount,
} from '../utils/stripe-checkout-session.utils';
import {
  minorToMajor,
  upperCurrency,
  eventTime,
  resolveCheckoutSessionStatus,
  extractCheckoutSession,
  extractPaymentIntentLike,
  extractCustomerId,
  extractPaymentMethodId,
  extractPaymentMethodFromSession,
  mapPaymentIntentUpdate,
} from '../utils/stripe-webhook.utils';

/** Payments with Stripe Checkout and, with a stored payment method, without the customer. */
@Injectable()
export class StripePayment implements PaymentProcessor {
  private readonly logger = new Logger(StripePayment.name);
  private readonly stripe: StripeClient | null;
  private readonly webhookSecret: string;

  constructor() {
    const { secretKey, webhookSecret } = STRIPE_SETTINGS.values;

    this.webhookSecret = webhookSecret ?? '';
    this.stripe = secretKey ? new StripeCtor(secretKey, { apiVersion: STRIPE_API_VERSION }) : null;
  }

  getType(): string {
    return STRIPE_PROCESSOR_TYPE;
  }

  getDisplayName(): string {
    return STRIPE_NAME;
  }

  supportsAutoPayment(): boolean {
    return true;
  }

  async createCheckoutSession(params: CreateCheckoutSessionParams): Promise<CheckoutSessionResult> {
    const sessionParams = buildStripeCheckoutSessionCreateParams(params, {
      fraudProtectionEnabled: STRIPE_SETTINGS.values.fraudProtectionEnabled,
    });
    const session = await this.client().checkout.sessions.create(sessionParams, {
      idempotencyKey: params.idempotencyKey,
    });

    if (!session.url) {
      throw new Error('Stripe did not return a checkout URL');
    }

    return {
      checkoutUrl: session.url,
      externalId: session.id,
    };
  }

  async createSetupSession(params: CreateSetupSessionParams): Promise<SetupSessionResult> {
    let stripeCustomerId = params.stripeCustomerId;

    if (!stripeCustomerId) {
      const customer = await this.client().customers.create(
        {
          email: params.customerEmail,
          metadata: params.metadata,
        },
        { idempotencyKey: `${params.idempotencyKey}-customer` },
      );

      stripeCustomerId = customer.id;
    }

    const session = await this.client().checkout.sessions.create(
      buildStripeSetupSessionCreateParams({ ...params, stripeCustomerId }),
      { idempotencyKey: params.idempotencyKey },
    );

    if (!session.url) {
      throw new Error('Stripe did not return a setup URL');
    }

    return {
      setupUrl: session.url,
      externalId: session.id,
      stripeCustomerId,
    };
  }

  async chargeOffSession(params: ChargeOffSessionParams): Promise<ChargeOffSessionResult> {
    try {
      const paymentIntent = await this.client().paymentIntents.create(
        {
          amount: toStripeAmount(params.amount, params.currency),
          currency: params.currency.toLowerCase(),
          customer: params.stripeCustomerId,
          payment_method: params.paymentMethodExternalId,
          off_session: true,
          confirm: true,
          metadata: {
            ...params.metadata,
            mode: 'auto',
            invoiceId: params.invoiceId,
          },
        },
        { idempotencyKey: params.idempotencyKey },
      );
      const status =
        paymentIntent.status === 'succeeded'
          ? 'succeeded'
          : paymentIntent.status === 'processing' || paymentIntent.status === 'requires_action'
            ? 'pending'
            : 'failed';

      return {
        externalId: paymentIntent.id,
        status,
        paymentMethodExternalId: extractPaymentMethodId(paymentIntent.payment_method),
      };
    } catch (error) {
      this.logger.warn(`Stripe off-session charge failed: ${(error as Error).message}`);

      const stripeError = error as { payment_intent?: { id?: string } };

      return {
        externalId: stripeError.payment_intent?.id ?? `failed-${params.idempotencyKey}`,
        status: 'failed',
      };
    }
  }

  getWebhookSignatureHeader(): string {
    return 'stripe-signature';
  }

  verifyWebhookSignature(rawBody: Buffer | string, signature: string | undefined): boolean {
    if (!this.webhookSecret || !signature) {
      return false;
    }

    try {
      const payload = typeof rawBody === 'string' ? rawBody : rawBody.toString('utf8');

      this.client().webhooks.constructEvent(payload, signature, this.webhookSecret);

      return true;
    } catch (error) {
      this.logger.warn(`Stripe webhook signature verification failed: ${(error as Error).message}`);

      return false;
    }
  }

  parseWebhookEvent(rawBody: Buffer | string): { eventId: string; type: string; data: unknown; created?: number } {
    const payload = typeof rawBody === 'string' ? rawBody : rawBody.toString('utf8');
    const parsed = JSON.parse(payload) as { id: string; type: string; data: unknown; created?: number };

    return { eventId: parsed.id, type: parsed.type, data: parsed.data, created: parsed.created };
  }

  async mapWebhookToPaymentUpdate(event: { type: string; data: unknown }): Promise<PaymentStatusUpdate | null> {
    if (event.type.startsWith('payment_intent.')) {
      return mapPaymentIntentUpdate(event);
    }

    const status = resolveCheckoutSessionStatus(event.type);

    if (!status) {
      return null;
    }

    let session = extractCheckoutSession(event.data);

    if (!session || session.mode === 'setup') {
      return null;
    }

    if (event.type === 'checkout.session.completed' && session.payment_status === 'unpaid') {
      return null;
    }

    const invoiceId = session.metadata?.invoiceId ?? session.client_reference_id;

    if (!invoiceId) {
      return null;
    }

    let paymentMethodExternalId = extractPaymentMethodFromSession(session);

    if (!paymentMethodExternalId && status === 'succeeded') {
      const expanded = await this.retrieveCheckoutSessionExpanded(session.id, ['payment_intent']);

      if (expanded) {
        session = expanded;
        paymentMethodExternalId = extractPaymentMethodFromSession(session);
      }
    }

    return {
      invoiceId,
      externalId: session.id,
      status,
      amountPaid: status === 'succeeded' ? minorToMajor(session.amount_total, session.currency) : undefined,
      currency: upperCurrency(session.currency),
      occurredAt: eventTime(event as { created?: number }),
      paymentIntentId:
        typeof session.payment_intent === 'string'
          ? session.payment_intent
          : session.payment_intent && typeof session.payment_intent === 'object'
            ? (session.payment_intent as { id?: string }).id
            : undefined,
      tenantId: session.metadata?.tenantId,
      userId: session.metadata?.userId,
      mode: 'checkout',
      paymentMethodExternalId,
      stripeCustomerId: extractCustomerId(session.customer),
    };
  }

  async mapWebhookToSetupUpdate(event: { type: string; data: unknown }): Promise<SetupStatusUpdate | null> {
    if (event.type === 'checkout.session.completed') {
      let session = extractCheckoutSession(event.data);

      if (!session || session.mode !== 'setup') {
        return null;
      }

      let paymentMethodExternalId = extractPaymentMethodFromSession(session);

      if (!paymentMethodExternalId) {
        const expanded = await this.retrieveCheckoutSessionExpanded(session.id, ['setup_intent']);

        if (expanded) {
          session = expanded;
          paymentMethodExternalId = extractPaymentMethodFromSession(session);
        }
      }

      if (!paymentMethodExternalId) {
        return null;
      }

      return {
        externalId: session.id,
        status: 'succeeded',
        tenantId: session.metadata?.tenantId,
        userId: session.metadata?.userId,
        paymentMethodExternalId,
        stripeCustomerId: extractCustomerId(session.customer),
      };
    }

    if (event.type === 'setup_intent.succeeded') {
      const setupIntent = extractPaymentIntentLike(event.data);

      if (!setupIntent) {
        return null;
      }

      const paymentMethodExternalId = extractPaymentMethodId(setupIntent.payment_method);

      if (!paymentMethodExternalId) {
        return null;
      }

      return {
        externalId: setupIntent.id,
        status: 'succeeded',
        tenantId: setupIntent.metadata?.tenantId,
        userId: setupIntent.metadata?.userId,
        paymentMethodExternalId,
        stripeCustomerId: extractCustomerId(setupIntent.customer),
      };
    }

    return null;
  }

  async refundPayment(params: RefundPaymentParams): Promise<RefundPaymentResult> {
    const paymentIntentId = await this.resolvePaymentIntentId(params.externalCheckoutSessionId);
    const refund = await this.client().refunds.create(
      {
        payment_intent: paymentIntentId,
        amount: toStripeAmount(params.amount, params.currency),
      },
      { idempotencyKey: params.idempotencyKey },
    );

    return { externalRefundId: refund.id };
  }

  async listBalanceTransactions(
    params: ListBalanceTransactionsParams,
  ): Promise<{ items: ProcessorBalanceTransaction[]; hasMore: boolean }> {
    const page = await this.client().balanceTransactions.list({
      limit: Math.min(Math.max(params.limit, 1), 100),
      ...(params.startingAfter ? { starting_after: params.startingAfter } : {}),
      ...(params.createdAfter ? { created: { gt: Math.floor(params.createdAfter.getTime() / 1000) } } : {}),
      expand: ['data.source'],
    });
    const items = page.data.map((bt) => {
      const source =
        bt.source && typeof bt.source === 'object' ? (bt.source as unknown as Record<string, unknown>) : null;
      const metadata = (source?.['metadata'] ?? {}) as Record<string, string | undefined>;
      const paymentIntent = source?.['payment_intent'];

      return {
        id: bt.id,
        type: bt.type,
        reportingCategory: bt.reporting_category,
        // Balance transactions carry their own (settlement) currency.
        amount: fromStripeAmount(bt.amount, bt.currency),
        fee: fromStripeAmount(bt.fee, bt.currency),
        net: fromStripeAmount(bt.net, bt.currency),
        currency: bt.currency.toUpperCase(),
        created: new Date(bt.created * 1000),
        availableOn: bt.available_on ? new Date(bt.available_on * 1000) : undefined,
        sourceId: typeof bt.source === 'string' ? bt.source : (source?.['id'] as string | undefined),
        paymentIntentId:
          typeof paymentIntent === 'string'
            ? paymentIntent
            : paymentIntent && typeof paymentIntent === 'object'
              ? ((paymentIntent as { id?: string }).id ?? undefined)
              : undefined,
        invoiceId: metadata['invoiceId'],
        payoutId: bt.type === 'payout' ? (source?.['id'] as string | undefined) : undefined,
        description: bt.description ?? undefined,
      } satisfies ProcessorBalanceTransaction;
    });

    return { items, hasMore: page.has_more };
  }

  private client(): StripeClient {
    if (!this.stripe) {
      throw new Error('Stripe is not configured');
    }

    return this.stripe;
  }

  private async retrieveCheckoutSessionExpanded(
    sessionId: string,
    expand: string[],
  ): Promise<StripeCheckoutSessionPayload | null> {
    try {
      const retrieved = await this.client().checkout.sessions.retrieve(sessionId, { expand });

      if (!retrieved || typeof retrieved !== 'object') {
        return null;
      }

      return retrieved as unknown as StripeCheckoutSessionPayload;
    } catch (error) {
      this.logger.warn(`Failed to retrieve expanded Stripe checkout session ${sessionId}: ${(error as Error).message}`);

      return null;
    }
  }

  /** Auto charges store the PaymentIntent id, checkout payments the session id. */
  private async resolvePaymentIntentId(externalId: string): Promise<string> {
    if (externalId.startsWith('pi_')) {
      return externalId;
    }

    const session = await this.client().checkout.sessions.retrieve(externalId, { expand: ['payment_intent'] });
    const paymentIntent = session.payment_intent;

    if (!paymentIntent) {
      throw new Error('Stripe checkout session has no payment intent');
    }

    return typeof paymentIntent === 'string' ? paymentIntent : paymentIntent.id;
  }
}
