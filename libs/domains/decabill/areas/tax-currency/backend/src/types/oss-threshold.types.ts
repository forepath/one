export interface OssLedgerAdjustment {
  previous: number;
  next: number;
  thresholdEur: number;
  thresholdExceededAt: Date | null;
}

/** Cross-border B2C net amount that is not yet in the EUR total (no exchange rate when it was recorded). */
export interface OssPendingAmount {
  id: string;
  calendarYear: number;
  invoiceId: string;
  currency: string;
  /** In `currency`; negative for a reversal of an invoice that was counted. */
  amount: number;
  /** Issue date of the invoice (conversion date), YYYY-MM-DD. */
  onDate: string;
}
