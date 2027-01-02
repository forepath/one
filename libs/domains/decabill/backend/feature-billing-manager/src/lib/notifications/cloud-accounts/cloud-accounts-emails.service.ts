import { CUSTOMER_EMAILS, type CustomerEmailsApi } from '@decabill/notifications-api';
import type { OutputLanguage } from '@forepath/shared/backend/util-i18n';
import { Inject, Injectable } from '@nestjs/common';

import type { SubscriptionEntity } from '../../entities/subscription.entity';

import { CLOUD_ACCOUNTS_EMAIL_ROUTING } from './cloud-accounts-emails.constants';

@Injectable()
export class CloudAccountsEmailsService {
  constructor(@Inject(CUSTOMER_EMAILS) private readonly emails: CustomerEmailsApi<OutputLanguage>) {}

  /** The provider refused the credentials. */
  async publishCustomerCloudAccountInvalid(
    userId: string,
    details: { accountName: string; providerName: string },
  ): Promise<void> {
    await this.send('customer_cloud_account.verification_failed', 'customer-cloud-account-invalid', userId, {
      accountName: details.accountName,
      providerName: details.providerName,
    });
  }

  /** Somebody in the office locked or unlocked the account. */
  async publishCustomerAccountLock(
    eventType: 'customer_cloud_account.locked' | 'customer_cloud_account.unlocked',
    userId: string,
    details: { accountName: string; providerName: string },
  ): Promise<void> {
    const templateKey =
      eventType === 'customer_cloud_account.locked'
        ? 'customer-cloud-account-locked'
        : 'customer-cloud-account-unlocked';

    await this.send(eventType, templateKey, userId, details);
  }

  /** The subscription ended, but its server is still in the account of the customer. */
  async publishCustomerCloudServerLeft(
    subscription: SubscriptionEntity,
    planName: string,
    details: { accountName: string; serverId: string },
  ): Promise<void> {
    await this.send('subscription.service.left_in_customer_cloud', 'customer-cloud-server-left', subscription.userId, {
      planName,
      accountName: details.accountName,
      serverId: details.serverId,
      ...(subscription.number ? { subscriptionNumber: subscription.number } : {}),
    });
  }

  private async send(
    eventType: keyof typeof CLOUD_ACCOUNTS_EMAIL_ROUTING,
    templateKey: string,
    userId: string,
    context: Record<string, string>,
  ): Promise<void> {
    await this.emails.send({
      eventType,
      userId,
      routing: CLOUD_ACCOUNTS_EMAIL_ROUTING[eventType],
      templateKey,
      context: () => context,
    });
  }
}
