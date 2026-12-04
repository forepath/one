/** Built-in collection provider: case file for any agency, outcomes recorded by admins. */
export const MANUAL_COLLECTION_PROVIDER = 'manual';
export const DEFAULT_COLLECTION_PROVIDER = MANUAL_COLLECTION_PROVIDER;

export enum CollectionCaseStatus {
  /** Created; the provider submission is pending or being retried. */
  PENDING = 'pending',
  /** Handed over to the provider / agency. */
  SUBMITTED = 'submitted',
  /** The provider could not take the case (see `statusReason`); can be retried or withdrawn. */
  FAILED = 'failed',
  /** Finished (see `outcome`). */
  CLOSED = 'closed',
}

export const COLLECTION_CASE_STATUSES = Object.values(CollectionCaseStatus);

export enum CollectionCaseOutcome {
  /** The claim was collected in full. */
  RECOVERED = 'recovered',
  /** Part was collected; the rest was written off. */
  PARTIALLY_RECOVERED = 'partially_recovered',
  /** Nothing (more) could be collected; the open balance was written off. */
  UNCOLLECTIBLE = 'uncollectible',
  /** Withdrawn from the agency (e.g. settled directly, disputed, handed over by mistake). */
  WITHDRAWN = 'withdrawn',
}

export const COLLECTION_CASE_OUTCOMES = Object.values(CollectionCaseOutcome);

export enum CollectionCaseEventType {
  HANDOVER = 'handover',
  SUBMITTED = 'submitted',
  SUBMISSION_FAILED = 'submission_failed',
  CASE_FILE_SENT = 'case_file_sent',
  PAYOUT = 'payout',
  STATUS = 'status',
  NOTE = 'note',
  DIRECT_PAYMENT = 'direct_payment',
  CLOSED = 'closed',
}

export const COLLECTION_NOTE_MAX_LENGTH = 500;
