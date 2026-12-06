/** Human-readable name and description of one webhook event type (localized with `$localize`). */
export interface WebhookEventText {
  /** Short name shown in pickers and delivery lists, e.g. "Ticket comment created". */
  label: string;
  /** One sentence describing when the event is sent. */
  description: string;
}
