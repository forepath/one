import type { CustomerEmail, DirectEmail, PartyEmail } from './types/customer-emails.types';
import type { NotificationListener } from './types/event-listener.types';
import type { RecipientProfile } from './types/recipients.types';

/** Sends events to webhooks and to the consoles. Payloads only have ids, names and codes, never secrets. */
export interface NotificationsApi {
  /** In the current tenant. `userId` is the customer that the event is about. */
  publish(type: string, data: Record<string, unknown>, userId?: string): void;
  /** In the tenant that owns the record, without one in the current. The payload starts with `tenantId`. */
  publishInTenant(tenantId: string | null, type: string, data: Record<string, unknown>, userId?: string): void;
  /** Hears of every event of this process. Errors of listeners have no effect. Returns a function that ends it. */
  addListener(listener: NotificationListener): () => void;
}

/** Emails to customers. All answers are `false` when there is no address. */
export interface CustomerEmailsApi<Language extends string = string> {
  send(email: CustomerEmail<Language>): Promise<boolean>;
  sendToParty(email: PartyEmail<Language>): Promise<boolean>;
  sendTo(email: DirectEmail<Language>): Promise<void>;
  /** Whether emails can reach the customer at all. */
  hasRecipient(userId: string): Promise<boolean>;
  /** Address for the receipts of the payment provider. Never the one for the sign-in. */
  findCheckoutEmail(customer: Pick<RecipientProfile, 'email' | 'notificationRouting'> | null): string | null;
}
