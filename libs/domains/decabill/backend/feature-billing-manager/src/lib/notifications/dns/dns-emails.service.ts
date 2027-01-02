import { CUSTOMER_EMAILS, type CustomerEmailsApi } from '@decabill/notifications-api';
import type { OutputLanguage } from '@forepath/shared/backend/util-i18n';
import { Inject, Injectable } from '@nestjs/common';

import { DNS_EMAIL_ROUTING } from './dns-emails.constants';

@Injectable()
export class DnsEmailsService {
  constructor(@Inject(CUSTOMER_EMAILS) private readonly emails: CustomerEmailsApi<OutputLanguage>) {}

  /** The provider refused the credentials. */
  async publishCustomerDnsAccountInvalid(
    userId: string,
    details: { accountName: string; providerName: string },
  ): Promise<void> {
    await this.send('customer_dns_account.verification_failed', 'customer-dns-account-invalid', userId, details);
  }

  /** Somebody in the office locked or unlocked the account. */
  async publishCustomerAccountLock(
    eventType: 'customer_dns_account.locked' | 'customer_dns_account.unlocked',
    userId: string,
    details: { accountName: string; providerName: string },
  ): Promise<void> {
    const templateKey =
      eventType === 'customer_dns_account.locked' ? 'customer-dns-account-locked' : 'customer-dns-account-unlocked';

    await this.send(eventType, templateKey, userId, details);
  }

  private async send(
    eventType: keyof typeof DNS_EMAIL_ROUTING,
    templateKey: string,
    userId: string,
    details: { accountName: string; providerName: string },
  ): Promise<void> {
    await this.emails.send({
      eventType,
      userId,
      routing: DNS_EMAIL_ROUTING[eventType],
      templateKey,
      context: () => ({ ...details }),
    });
  }
}
