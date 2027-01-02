import type { WebhookEventTexts } from '@forepath/notification-delivery-api';
import type { FpcCheckPickerItem } from '@forepath/shared/frontend/ui-components';

import { sharedWebhookEventTexts } from '../labels/shared-webhook-event.labels';

/** An event with its name for people. */
export interface WebhookEventView {
  /** As it is sent, such as `ticket.comment.created`. */
  type: string;
  label: string;
  /** `null` for events without a text. */
  description: string | null;
}

/** `ticket.comment.created` becomes `Ticket comment created`. */
function toReadableName(type: string): string {
  const words = type.replace(/[._:\s-]+/g, ' ').trim();

  return words ? words.charAt(0).toUpperCase() + words.slice(1) : type;
}

/** Looks up the names of events. The texts are read with the first event, when the translations are loaded. */
export function createEventViews(sources: readonly (() => WebhookEventTexts)[]): (type: string) => WebhookEventView {
  let texts: WebhookEventTexts | undefined;

  return (type) => {
    texts ??= Object.assign({}, sharedWebhookEventTexts(), ...sources.map((source) => source())) as WebhookEventTexts;
    const text = Object.hasOwn(texts, type) ? texts[type] : undefined;

    return { type, label: text?.label ?? toReadableName(type), description: text?.description ?? null };
  };
}

/** For the picker, which searches names, descriptions and types. */
export const toEventPickerItem = ({ type, label, description }: WebhookEventView): FpcCheckPickerItem => ({
  id: type,
  label,
  hint: description,
  code: type,
});
