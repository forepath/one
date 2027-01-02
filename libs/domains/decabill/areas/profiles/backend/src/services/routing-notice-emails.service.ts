import { CUSTOMER_EMAILS, type CustomerEmailsApi, type NotificationRoutingGroup } from '@decabill/notifications-api';
import type { OutputLanguage } from '@forepath/shared/backend/util-i18n';
import { Inject, Injectable } from '@nestjs/common';

import { ROUTING_NOTICE_EMAIL } from '../constants/routing-notice-email.constants';
import { ROUTING_CHANGED_EVENT } from '../events/profiles.events';

const groupLabel = (group: NotificationRoutingGroup, language: OutputLanguage): string =>
  ROUTING_NOTICE_EMAIL.messages[language][`email.notificationRoutingChanged.group.${group}`] ?? group;

@Injectable()
export class RoutingNoticeEmailsService {
  constructor(@Inject(CUSTOMER_EMAILS) private readonly emails: CustomerEmailsApi<OutputLanguage>) {}

  /**
   * Security notice: emails of these groups go elsewhere now. It goes to the earlier address of the profile, because
   * somebody else may already control the current one, and as a copy to the address of the account. It never names the
   * new addresses. `false` when no email was queued.
   */
  async send(
    userId: string,
    groups: NotificationRoutingGroup[],
    previousProfileEmail?: string | null,
    referenceValue?: string | null,
  ): Promise<boolean> {
    return await this.emails.send({
      eventType: ROUTING_CHANGED_EVENT,
      userId,
      routing: null,
      recipient: ({ profileEmail, accountEmail }) => {
        const to = previousProfileEmail?.trim() || profileEmail || accountEmail;

        if (!to) return null;

        return accountEmail && accountEmail.toLowerCase() !== to.toLowerCase() ? { to, cc: [accountEmail] } : { to };
      },
      templateKey: ROUTING_NOTICE_EMAIL.template,
      context: ({ language }) => ({
        groups: groups.map((group) => groupLabel(group, language)),
        ...(referenceValue ? { referenceValue } : {}),
      }),
    });
  }
}
