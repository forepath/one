import type StripeCtor from 'stripe';

export type StripeClient = ReturnType<typeof StripeCtor>;

export interface StripeCheckoutSessionPayload {
  id: string;
  mode?: string | null;
  metadata?: Record<string, string | undefined>;
  client_reference_id?: string | null;
  amount_total?: number | null;
  currency?: string | null;
  payment_status?: string | null;
  customer?: string | { id?: string } | null;
  payment_intent?: string | { id?: string; payment_method?: string | { id?: string } | null } | null;
  setup_intent?: string | { id?: string; payment_method?: string | { id?: string } | null } | null;
}

export interface StripePaymentIntentPayload {
  id: string;
  status?: string | null;
  amount?: number | null;
  amount_received?: number | null;
  currency?: string | null;
  metadata?: Record<string, string | undefined>;
  customer?: string | { id?: string } | null;
  payment_method?: string | { id?: string } | null;
}

/** Options of a checkout that the operator decides. */
export interface StripeCheckoutSessionBuildOptions {
  fraudProtectionEnabled: boolean;
}

interface StripeSessionParams {
  success_url: string;
  cancel_url: string;
  metadata: Record<string, string>;
  customer?: string;
  customer_email?: string;
}

/** Checkout of one invoice. */
export interface StripeCheckoutSessionParams extends StripeSessionParams {
  mode: 'payment';
  client_reference_id: string;
  line_items: {
    price_data: { currency: string; unit_amount: number; product_data: { name: string } };
    quantity: number;
  }[];
  payment_intent_data: { setup_future_usage: 'off_session'; metadata: Record<string, string> };
  payment_method_options?: { card: { request_three_d_secure: 'automatic' } };
}

/** Stores a payment method without a payment. */
export interface StripeSetupSessionParams extends StripeSessionParams {
  mode: 'setup';
  currency: string;
  setup_intent_data: { metadata: Record<string, string> };
}
