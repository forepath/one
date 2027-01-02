import type { NotificationRoute } from './notification-routing.types';

/** References of a customer on a business document. */
export interface ReferenceCarrier {
  customerOrderReference?: string | null;
  customerContractReference?: string | null;
  customerProjectReference?: string | null;
  buyerReference?: string | null;
}

/** What emails and messages need of a customer. */
export interface RecipientProfile {
  id: string;
  firstName?: string | null;
  email?: string | null;
  language?: string | null;
  /** As it is stored. */
  notificationRouting?: unknown;
}

/** Who customers are and where they want their emails. Everything in the current tenant. */
export interface RecipientDirectory {
  findProfile(userId: string): Promise<RecipientProfile | null>;
  /** The address for the sign-in. */
  findAccountEmail(userId: string): Promise<string | undefined>;
  /** Route of the first reference that has one: order, contract, project, buyer. */
  findReferenceRoute(userId: string, document: ReferenceCarrier): Promise<NotificationRoute | null>;
}

/** Service that a notice is about. */
export interface NoticeTarget {
  subscriptionId: string;
  itemId?: string;
  ownerUserId: string;
}

export interface NoticeTargets {
  /** `null` when it does not exist in the current tenant. One of the two ids is given. */
  findTarget(service: { subscriptionId?: string; itemId?: string }): Promise<NoticeTarget | null>;
}

/** Languages of everything that leaves the application, in the current tenant. */
export interface OutputLanguages<Language extends string = string> {
  defaultLanguage(): Language;
  forProfile(profile: { language?: string | null } | null | undefined): Language;
  /** Language in which a record was issued. */
  ofRecord(record: { language?: string | null } | null | undefined): Language;
  /** Text for people, with values for its placeholders. */
  translate(language: Language, key: string, params?: Record<string, string | number>): string;
}
