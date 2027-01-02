/** Name of an event for people. */
export interface WebhookEventText {
  /** Such as "Ticket comment created". */
  label: string;
  /** One sentence that says when it is sent. */
  description: string;
}

export type WebhookEventTexts = Readonly<Record<string, WebhookEventText>>;
