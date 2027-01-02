export type LetterWebhookEventType =
  | 'letter.submitted'
  | 'letter.sent'
  | 'letter.delivered'
  | 'letter.undeliverable'
  | 'letter.action_required'
  | 'letter.canceled';

/** Generic spool job failure codes (never provider or exception text). */
export type SpoolJobFailureCode = 'no_handler' | 'permanent_error' | 'retries_exhausted';
