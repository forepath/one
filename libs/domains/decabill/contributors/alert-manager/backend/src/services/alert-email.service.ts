import {
  ADDRESS_EMAILS,
  type AddressEmailsApi,
  CUSTOMER_LANGUAGES,
  type CustomerLanguagesApi,
  USERS,
  type UsersApi,
} from '@forepath/decabill/backend/util-contributor-host';
import { Inject, Injectable } from '@nestjs/common';

import {
  ALERT_CODE_TTL_MS,
  ALERT_EMAIL_EVENT_CODE,
  ALERT_EMAIL_EVENT_MESSAGE,
} from '../constants/alert-manager.constants';
import type { AlertLanguage, AlertMessage } from '../types/alert-message.types';
import { alertMessageText } from '../utils/alert-message.utils';

/**
 * Emails of the add-on through the regular email queue. They always go to exactly the address of the channel: the
 * notification routing of the customer profile does not apply, the channels are the routing.
 */
@Injectable()
export class AlertEmailService {
  constructor(
    @Inject(USERS) private readonly users: UsersApi,
    @Inject(CUSTOMER_LANGUAGES) private readonly languages: CustomerLanguagesApi,
    @Inject(ADDRESS_EMAILS) private readonly emails: AddressEmailsApi,
  ) {}

  /** Current login email of the account. */
  async loginEmail(userId: string): Promise<string | null> {
    return (await this.users.findByIdForTenant(userId))?.email?.trim() || null;
  }

  async language(userId: string): Promise<AlertLanguage> {
    return await this.languages.getLanguage(userId);
  }

  async sendMessage(to: string, message: AlertMessage, language: AlertLanguage, deliveryId: string): Promise<void> {
    const { title, facts } = alertMessageText(message, language);

    await this.emails.send(ALERT_EMAIL_EVENT_MESSAGE, {
      to,
      language,
      correlationId: deliveryId,
      context: {
        title,
        facts,
        isTest: message.kind === 'test',
        isResolved: message.kind === 'resolved',
      },
    });
  }

  async sendCode(to: string, code: string, language: AlertLanguage, correlationId: string): Promise<void> {
    await this.emails.send(ALERT_EMAIL_EVENT_CODE, {
      to,
      language,
      correlationId,
      context: { code, minutes: ALERT_CODE_TTL_MS / 60_000 },
    });
  }
}
