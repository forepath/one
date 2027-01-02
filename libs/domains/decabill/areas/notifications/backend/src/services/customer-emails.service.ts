import {
  type CustomerEmail,
  type CustomerEmailsApi,
  type DirectEmail,
  type EmailContext,
  type EmailParty,
  type EmailRecipient,
  normalizeNotificationRouting,
  type NotificationRoute,
  NotificationRoutingGroup,
  OUTPUT_LANGUAGES_SOURCE,
  type OutputLanguages,
  type PartyEmail,
  RECIPIENT_DIRECTORY,
  type RecipientDirectory,
  type RecipientProfile,
} from '@decabill/notifications-api';
import { EMAIL_DELIVERY, type EmailDelivery } from '@forepath/notification-delivery-api';
import { getTenantIdOrDefault } from '@forepath/shared/backend/util-http-context';
import { normalizeOutputLanguage, type OutputLanguage } from '@forepath/shared/backend/util-i18n';
import { Inject, Injectable, Logger } from '@nestjs/common';

import { createEmailFormat } from '../utils/email-format.utils';

const toRecipient = ({ email, cc }: NotificationRoute): EmailRecipient =>
  cc.length > 0 ? { to: email, cc: [...cc] } : { to: email };
const addressOf = (carrier: { email?: string | null } | null): string | undefined =>
  carrier?.email?.trim() || undefined;

/**
 * Finds the recipient, the language and the greeting of emails to customers. An email goes to the route of a reference
 * on the document, the route of the customer for its group, the address of the profile or the address of the account.
 * Carbon copies come from the same place as the recipient.
 */
@Injectable()
export class CustomerEmailsService implements CustomerEmailsApi<OutputLanguage> {
  private readonly logger = new Logger(CustomerEmailsService.name);

  constructor(
    @Inject(EMAIL_DELIVERY) private readonly delivery: EmailDelivery,
    @Inject(RECIPIENT_DIRECTORY) private readonly directory: RecipientDirectory,
    @Inject(OUTPUT_LANGUAGES_SOURCE) private readonly languages: OutputLanguages<OutputLanguage>,
  ) {}

  async send(email: CustomerEmail<OutputLanguage>): Promise<boolean> {
    const { eventType, userId, record } = email;
    const profile = await this.directory.findProfile(userId);
    const recipient = await this.findRecipient(email, profile);

    if (!recipient) {
      this.logger.warn(`No address for user ${userId}, skipping ${eventType} email`);

      return false;
    }

    const language = record ? this.languages.ofRecord(record) : this.languages.forProfile(profile);

    await this.dispatch(email, recipient, language, this.greetingOf(profile?.firstName, language));

    return true;
  }

  async sendToParty(email: PartyEmail<OutputLanguage>): Promise<boolean> {
    const { party, routing } = email;
    const profile = party.kind === 'customer' && party.userId ? await this.directory.findProfile(party.userId) : null;
    const recipient = await this.findPartyRecipient(party, profile, routing);

    if (!recipient) return false;

    const language = normalizeOutputLanguage(email.language) ?? this.languages.defaultLanguage();
    const name = profile?.firstName?.trim() || party.name?.trim();

    await this.dispatch(email, recipient, language, this.greetingOf(name, language));

    return true;
  }

  async sendTo(email: DirectEmail<OutputLanguage>): Promise<void> {
    const language = normalizeOutputLanguage(email.language) ?? this.languages.defaultLanguage();

    await this.dispatch(email, { to: email.to }, language);
  }

  async hasRecipient(userId: string): Promise<boolean> {
    return Boolean(await this.findFallback(userId, await this.directory.findProfile(userId)));
  }

  findCheckoutEmail(customer: Pick<RecipientProfile, 'email' | 'notificationRouting'> | null): string | null {
    return (
      normalizeNotificationRouting(customer?.notificationRouting)[NotificationRoutingGroup.PAYMENTS]?.email ??
      addressOf(customer) ??
      null
    );
  }

  private async dispatch(
    email: {
      eventType: string;
      templateKey: string;
      context: EmailContext<OutputLanguage>;
      attachments?: CustomerEmail['attachments'];
      correlationId?: string;
    },
    recipient: EmailRecipient,
    language: OutputLanguage,
    greeting: Record<string, unknown> = {},
  ): Promise<void> {
    const { eventType, templateKey, context, attachments, correlationId } = email;

    await this.delivery.publish({
      eventType,
      scopeKey: getTenantIdOrDefault(),
      ...recipient,
      templateKey,
      language,
      templateContext: { ...greeting, ...context(createEmailFormat(language, this.languages)) },
      ...(attachments?.length ? { attachments } : {}),
      ...(correlationId === undefined ? {} : { correlationId }),
    });
  }

  private async findRecipient(
    { userId, routing, document, recipient }: CustomerEmail<OutputLanguage>,
    profile: RecipientProfile | null,
  ): Promise<EmailRecipient | null> {
    if (recipient) {
      return recipient({
        profileEmail: addressOf(profile),
        accountEmail: await this.directory.findAccountEmail(userId),
      });
    }

    const route =
      (document && (await this.directory.findReferenceRoute(userId, document))) ||
      (routing && normalizeNotificationRouting(profile?.notificationRouting)[routing]);

    if (route) return toRecipient(route);

    const fallback = await this.findFallback(userId, profile);

    return fallback ? { to: fallback } : null;
  }

  private async findPartyRecipient(
    party: EmailParty,
    profile: RecipientProfile | null,
    routing: NotificationRoutingGroup,
  ): Promise<EmailRecipient | null> {
    const isCustomer = party.kind === 'customer' && !!party.userId;
    const route = isCustomer && normalizeNotificationRouting(profile?.notificationRouting)[routing];

    if (route) return toRecipient(route);

    const to = addressOf(party) ?? (isCustomer ? await this.findFallback(party.userId as string, profile) : null);

    return to ? { to } : null;
  }

  private async findFallback(userId: string, profile: RecipientProfile | null): Promise<string | null> {
    return addressOf(profile) ?? (await this.directory.findAccountEmail(userId)) ?? null;
  }

  /** Without a name the templates use a neutral salutation. */
  private greetingOf(name: string | null | undefined, language: OutputLanguage): Record<string, unknown> {
    const recipientName = name?.trim();

    return recipientName
      ? { recipientName }
      : {
          recipientName: this.languages.translate(language, 'common.customerFallbackName'),
          greetingFallback: true,
        };
  }
}
