import type { ProviderSettingDefinition } from '../../utils/provider-settings.types';
import type { CollectionCaseOutcome } from '../constants/collection.constants';
import type { CollectionCaseData } from '../services/dunning-documents.service';

/** Everything a provider needs to take over a claim. */
export interface CollectionCaseSubmission {
  caseId: string;
  caseNumber: string;
  data: CollectionCaseData;
  /** Case file PDF (summary, invoice, all notices) and its JSON export. */
  caseFile: { pdf: Buffer; pdfStorageKey: string; json: Buffer; jsonStorageKey: string };
  /** Stable per case: retries must not create a second case at the provider. */
  idempotencyKey: string;
}

export interface CollectionSubmissionResult {
  /** The provider's case id (`null` for providers without an API, e.g. the manual provider). */
  externalId: string | null;
  /** Agency the case went to (shown on the case). */
  agencyName?: string | null;
  /** Recipient when the case file was emailed. */
  sentTo?: string | null;
}

/** A provider callback mapped onto the case lifecycle. */
export interface CollectionProviderEvent {
  externalCaseId: string;
  /** Unique per event (idempotency of payouts and status changes). */
  eventId: string;
  type: 'payout' | 'status' | 'closed';
  occurredAt: Date;
  /** Payout: collected from the debtor (gross, applied to the invoice). */
  amount?: number;
  /** Payout: commission the agency retained. */
  commission?: number;
  /** Closed: outcome reported by the agency. */
  outcome?: CollectionCaseOutcome;
  reason?: string | null;
}

/**
 * Collection provider (agency) that takes over overdue claims (`BILLING_DEFAULT_COLLECTION_PROVIDER`, built-in:
 * `manual`; more via `DYNAMIC_COLLECTION_PROVIDERS`). Configuration is read per call inside the tenant context, so each
 * tenant may use its own agency account. Providers with an API report progress through signed webhooks
 * (`POST /api/webhooks/collection/{type}`); without one, admins record payouts and outcomes.
 */
export interface CollectionProvider {
  getType(): string;
  getDisplayName(): string;
  /** Console settings (credentials etc.), shown under Administration → Settings → Providers. */
  readonly settings?: readonly ProviderSettingDefinition[];
  /** Whether the provider has what it needs in the current tenant context. */
  isConfigured(): boolean;
  submitCase(submission: CollectionCaseSubmission): Promise<CollectionSubmissionResult>;
  /** Tells the agency that the debtor paid the creditor directly (optional). */
  reportDirectPayment?(externalId: string, amount: number, occurredAt: Date): Promise<void>;
  /** Withdraws a case at the agency (optional). */
  withdrawCase?(externalId: string, reason: string | null): Promise<void>;
  /** Request header carrying the webhook signature (lower case); providers without webhooks omit the hooks below. */
  getWebhookSignatureHeader?(): string;
  /** Provider case id referenced by an (unverified) webhook body; used only to resolve the case and its tenant. */
  extractWebhookCaseId?(rawBody: string): string | null;
  /** Verifies the webhook signature with the current tenant's secret (constant time). */
  verifyWebhookSignature?(rawBody: string, signature: string | undefined): boolean;
  /** Maps a verified webhook body onto case events. */
  parseWebhookEvents?(rawBody: string): CollectionProviderEvent[];
}

/** Provider failure; `retryable` marks transient problems (network, rate limit, outage). */
export class CollectionProviderError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = 'CollectionProviderError';
  }
}
