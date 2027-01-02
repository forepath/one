import { CUSTOMER_EMAILS, type CustomerEmailsApi, type NotificationRoutingGroup } from '@decabill/notifications-api';
import type { OutputLanguage } from '@forepath/shared/backend/util-i18n';
import { Inject, Injectable } from '@nestjs/common';

import { BILLING_MESSAGES } from '../../i18n/billing-messages';

import { PROFILES_EMAIL_ROUTING } from './profiles-emails.constants';

const groupLabel = (group: NotificationRoutingGroup, language: OutputLanguage): string => {
  const key = `email.notificationRoutingChanged.group.${group}`;

  return BILLING_MESSAGES.has(key) ? BILLING_MESSAGES.translate(language, key) : group;
};

@Injectable()
export class ProfilesEmailsService {
  constructor(@Inject(CUSTOMER_EMAILS) private readonly emails: CustomerEmailsApi<OutputLanguage>) {}

  /**
   * Security notice: emails of these groups go elsewhere now. It goes to the earlier address of the profile, because
   * somebody else may already control the current one, and as a copy to the address of the account. It never names the
   * new addresses. `false` when no email was queued.
   */
  async publishNotificationRoutingChanged(
    userId: string,
    groups: NotificationRoutingGroup[],
    previousProfileEmail?: string | null,
    referenceValue?: string | null,
  ): Promise<boolean> {
    return await this.emails.send({
      eventType: 'customer_profile.notification_routing_changed',
      userId,
      routing: PROFILES_EMAIL_ROUTING['customer_profile.notification_routing_changed'],
      recipient: ({ profileEmail, accountEmail }) => {
        const to = previousProfileEmail?.trim() || profileEmail || accountEmail;

        if (!to) return null;

        return accountEmail && accountEmail.toLowerCase() !== to.toLowerCase() ? { to, cc: [accountEmail] } : { to };
      },
      templateKey: 'notification-routing-changed',
      context: ({ language }) => ({
        groups: groups.map((group) => groupLabel(group, language)),
        ...(referenceValue ? { referenceValue } : {}),
      }),
    });
  }
}
