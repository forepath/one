import type { Type } from '@nestjs/common';

export type EventData = Readonly<Record<string, unknown>>;

export type EventSeverity = 'success' | 'info' | 'warning' | 'danger';

/** A message in the consoles that follows from an event. */
export interface EventNotice {
  /** Who gets it. The application names the groups, for example `customer` or `staff`. */
  readonly audience: string;
  /** `null` when this event is not worth a message. */
  readonly severity: EventSeverity | ((data: EventData) => EventSeverity | null);
  /** Fields of the event for the text, or `[name in the text, field]`. Never secrets, addresses or error texts of others. */
  readonly params: readonly (string | readonly [string, string])[];
  /** Key of the problem that the event reports. The message stays open until an event with the key in `resolves`. */
  readonly resolveKey?: (data: EventData) => string | null;
  /** Key of the problem that the event ends. */
  readonly resolves?: (data: EventData) => string | null;
}

/** An email that goes out with an event. */
export interface EventEmail {
  /** Name of the template, for example `antivirus-threat-detected`. */
  readonly template: string;
  /** Group of recipients. The application names them, for example `service`. `null`: always to a fixed address. */
  readonly routing: string | null;
  /** Handlebars sources. They use the layout of the application and the texts below. */
  readonly html: string;
  readonly text: string;
  /** Texts per language with their keys: `email.antivirusThreatDetected.subject` and what the template uses. */
  readonly messages: Readonly<Record<string, Readonly<Record<string, string>>>>;
}

export interface EventOptions {
  /** Class with the fields of the event. Fields that it does not name are never sent. */
  readonly payload: Type<object>;
  /** Permission that is needed to see the event. */
  readonly scope: string;
  /** Whether administrators can send it to other systems. */
  readonly webhook: boolean;
  readonly notice?: EventNotice;
  readonly email?: EventEmail;
}

export interface EventDefinition extends EventOptions {
  /** Name as in `antivirus_threat.detected`. Webhook subscriptions store it, so it never changes. */
  readonly type: string;
}

/** Declares something that happens, and everything that follows from it. */
export const event = (type: string, options: EventOptions): EventDefinition => ({ ...options, type });

/** Key of a problem from fields of the event, for example `antivirus_threat:<itemId>`. `null` when one is missing. */
export const eventKey =
  (prefix: string, ...fields: readonly string[]) =>
  (data: EventData): string | null => {
    const values = fields.map((field) => data[field]);

    return values.every((value) => typeof value === 'string' && value.trim() !== '')
      ? [prefix, ...values.map((value) => String(value).trim())].join(':')
      : null;
  };

/** Start of the texts of an email, `email.antivirusThreatDetected`. */
export const emailTextPrefix = (template: string): string =>
  `email.${template.replace(/-([a-z0-9])/g, (_, letter: string) => letter.toUpperCase())}`;
