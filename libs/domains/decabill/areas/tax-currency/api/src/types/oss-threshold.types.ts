export interface OssThresholdDecision {
  /** True when destination-country VAT (OSS) should apply. */
  ossDestinationApplies: boolean;
  crossBorderB2cNetTotal: number;
  thresholdEur: number;
  thresholdExceeded: boolean;
  registeredOverride: boolean;
  /**
   * Cross-border sales not yet in the EUR total because no exchange rate exists for their currency (original
   * currency, per currency). They are added as soon as a rate is available.
   */
  pendingUnconverted: Array<{ currency: string; amount: number }>;
}

/** Net amount of an invoice in its own currency (converted to EUR at `at`, the invoice's issue date). */
export interface OssNetAmount {
  netAmount: number;
  /** ISO 4217 code of `netAmount`; EUR when omitted. */
  currency?: string | null;
  /** Invoice the amount belongs to (keeps unconvertible amounts per invoice until a rate exists). */
  invoiceId?: string;
  tenantId?: string;
}
