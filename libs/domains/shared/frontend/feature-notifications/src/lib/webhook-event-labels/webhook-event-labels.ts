import type { WebhookEventText } from './webhook-event-text.types';
import { agenstraWebhookEventTexts } from './webhook-event-texts.agenstra';
import { decabillWebhookEventTextsPart1 } from './webhook-event-texts.decabill-1';
import { decabillWebhookEventTextsPart2 } from './webhook-event-texts.decabill-2';
import { sharedWebhookEventTexts } from './webhook-event-texts.shared';

/** A webhook event type with its human-readable name (the raw type stays visible for integrators). */
export interface WebhookEventView {
  /** Raw event type as sent in the payload, e.g. `ticket.comment.created`. */
  type: string;
  /** Localized name; falls back to the humanized type for types this console does not know. */
  label: string;
  /** Localized description of when the event is sent; `null` for unknown types. */
  description: string | null;
  /** Whether the console has a text for this type. */
  known: boolean;
}

let eventTexts: Readonly<Record<string, WebhookEventText>> | undefined;

/**
 * Texts of every webhook event of both consoles (shared events, Agenstra, Decabill). Built lazily so `$localize` runs after the
 * translations are loaded.
 */
function webhookEventTexts(): Readonly<Record<string, WebhookEventText>> {
  eventTexts ??= {
    ...sharedWebhookEventTexts(),
    ...agenstraWebhookEventTexts(),
    ...decabillWebhookEventTextsPart1(),
    ...decabillWebhookEventTextsPart2(),
  };

  return eventTexts;
}

/** `ticket.comment.created` becomes `Ticket comment created`. */
function humanizeWebhookEventType(type: string): string {
  const words = type
    .replace(/[._:-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return words ? words.charAt(0).toUpperCase() + words.slice(1) : type;
}

export function toWebhookEventView(type: string): WebhookEventView {
  const texts = webhookEventTexts();
  const text = Object.prototype.hasOwnProperty.call(texts, type) ? texts[type] : undefined;

  return {
    type,
    label: text?.label ?? humanizeWebhookEventType(type),
    description: text?.description ?? null,
    known: !!text,
  };
}

export function toWebhookEventViews(types: readonly string[]): WebhookEventView[] {
  return types.map((type) => toWebhookEventView(type));
}

/** Search of the event picker: localized label, description and the raw type (case-insensitive). */
export function filterWebhookEventViews(views: readonly WebhookEventView[], query: string): WebhookEventView[] {
  const normalized = query.trim().toLowerCase();

  return normalized
    ? views.filter((view) => `${view.type} ${view.label} ${view.description ?? ''}`.toLowerCase().includes(normalized))
    : [...views];
}
