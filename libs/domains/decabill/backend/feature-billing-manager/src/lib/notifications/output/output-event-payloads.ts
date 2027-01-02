import type { LetterWebhookEventType } from './output-events.types';

const LETTER_EVENT_BY_STATUS: Record<string, LetterWebhookEventType> = {
  submitted: 'letter.submitted',
  sent: 'letter.sent',
  delivered: 'letter.delivered',
  undeliverable: 'letter.undeliverable',
  action_required: 'letter.action_required',
  cancelled: 'letter.canceled',
};

/** Webhook event of a postal letter status (one event per status); `null` for unknown statuses. */
export function letterEventTypeForStatus(status: string): LetterWebhookEventType | null {
  return LETTER_EVENT_BY_STATUS[status] ?? null;
}
