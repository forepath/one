import type { NotificationRoutingGroup } from '../constants/notification-routing.constants';

import type { ReferenceCarrier } from './recipients.types';

/** A stored file that goes out with an email. */
export interface EmailAttachment {
  storageKey: string;
  filename: string;
}

/** Writes values in the language of the email. */
export interface EmailFormat<Language extends string = string> {
  readonly language: Language;
  /** As in `1,234.50 EUR`, with as many decimals as the currency has. */
  amount(value: number, currency: string): string;
  /** `undefined` for an empty or wrong date. */
  date(value: Date | string | null | undefined): string | undefined;
  /** Like `date`, but texts are labels already and stay as they are. */
  dateLabel(value: Date | string | null | undefined): string | undefined;
  /** As in `1 Aug 2026, 10:20 UTC`. */
  dateTimeUtc(value: Date): string;
}

export type EmailContext<Language extends string = string> = (format: EmailFormat<Language>) => Record<string, unknown>;

interface EmailContent<Language extends string> {
  eventType: string;
  templateKey: string;
  /** Values for the template. Never secrets, paths or error texts of others. */
  context: EmailContext<Language>;
  attachments?: EmailAttachment[];
  correlationId?: string;
}

/** An email to a customer. It starts with a greeting. */
export interface CustomerEmail<Language extends string = string> extends EmailContent<Language> {
  /** Account of the customer. */
  userId: string;
  /** Decides which route of the customer counts, or `null` for emails that are never rerouted. */
  routing: NotificationRoutingGroup | null;
  /** Business document whose references can have a route of their own. It wins over the route of the customer. */
  document?: ReferenceCarrier;
  /** Issued record with its language. Without it the email is in the language of the customer. */
  record?: { language?: string | null };
  /** Chooses the recipient instead of the routes. `null` sends nothing. */
  recipient?: (addresses: CustomerAddresses) => EmailRecipient | null;
}

/** Somebody who takes part in a document. */
export interface EmailParty {
  kind: string;
  userId?: string | null;
  name?: string | null;
  email?: string | null;
}

/** An email to somebody who takes part in a document. Customers are routed, everybody else gets it at the own address. */
export interface PartyEmail<Language extends string = string> extends EmailContent<Language> {
  party: EmailParty;
  routing: NotificationRoutingGroup;
  /** Language of the document. Without one it is the default of the tenant. */
  language: string | null | undefined;
}

/** An email to a fixed address, without a greeting. */
export interface DirectEmail<Language extends string = string> extends EmailContent<Language> {
  to: string;
  /** The language of a person, otherwise the default of the tenant. */
  language?: string | null;
}

export interface EmailRecipient {
  to: string;
  cc?: string[];
}

export interface CustomerAddresses {
  profileEmail?: string;
  /** The address for the sign-in. */
  accountEmail?: string;
}
