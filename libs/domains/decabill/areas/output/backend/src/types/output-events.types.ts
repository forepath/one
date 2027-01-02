export type LetterEventType =
  | 'letter.submitted'
  | 'letter.sent'
  | 'letter.delivered'
  | 'letter.undeliverable'
  | 'letter.action_required'
  | 'letter.canceled';

export type SpoolJobEventType = 'spool_job.completed' | 'spool_job.failed' | 'spool_job.canceled';

/** Never the text of an error, which may contain data of customers. */
export type SpoolJobFailureCode = 'no_handler' | 'permanent_error' | 'retries_exhausted';
