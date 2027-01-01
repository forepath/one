import { UsersRepository } from '@forepath/identity/backend';
import {
  type EmailPublishContext,
  EmailNotificationDispatcherService,
  getTenantIdOrDefault,
} from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import { CustomerProfilesRepository } from '../../../repositories/customer-profiles.repository';
import {
  ALERT_CODE_TTL_MS,
  ALERT_EMAIL_EVENT_CODE,
  ALERT_EMAIL_EVENT_MESSAGE,
  ALERT_EMAIL_TEMPLATE_CODE,
  ALERT_EMAIL_TEMPLATE_MESSAGE,
} from '../constants/alert-manager.constants';
import { alertMessageText, type AlertLanguage, type AlertMessage } from '../utils/alert-message.utils';

/**
 * Emails of the add-on through the regular email queue. They always go to exactly the address of the channel: the
 * notification routing of the customer profile does not apply, the channels are the routing.
 */
@Injectable()
export class AlertEmailService {
  constructor(
    private readonly users: UsersRepository,
    private readonly profiles: CustomerProfilesRepository,
    private readonly dispatcher: EmailNotificationDispatcherService,
  ) {}

  /** Current login email of the account. */
  async loginEmail(userId: string): Promise<string | null> {
    return (await this.users.findByIdForTenant(userId))?.email?.trim() || null;
  }

  async language(userId: string): Promise<AlertLanguage> {
    const language = (await this.profiles.findByUserId(userId))?.language ?? process.env['BILLING_DEFAULT_LANGUAGE'];

    return language?.trim().toLowerCase().startsWith('de') ? 'de' : 'en';
  }

  async sendMessage(to: string, message: AlertMessage, language: AlertLanguage, deliveryId: string): Promise<void> {
    const { title, facts } = alertMessageText(message, language);

    await this.publish({
      to,
      eventType: ALERT_EMAIL_EVENT_MESSAGE,
      templateKey: ALERT_EMAIL_TEMPLATE_MESSAGE,
      language,
      correlationId: deliveryId,
      templateContext: {
        title,
        facts,
        isTest: message.kind === 'test',
        isResolved: message.kind === 'resolved',
      },
    });
  }

  async sendCode(to: string, code: string, language: AlertLanguage, correlationId: string): Promise<void> {
    await this.publish({
      to,
      eventType: ALERT_EMAIL_EVENT_CODE,
      templateKey: ALERT_EMAIL_TEMPLATE_CODE,
      language,
      correlationId,
      templateContext: { code, minutes: ALERT_CODE_TTL_MS / 60_000 },
    });
  }

  private async publish(context: Omit<EmailPublishContext, 'scopeKey'>): Promise<void> {
    await this.dispatcher.publish({ ...context, scopeKey: getTenantIdOrDefault() });
  }
}
