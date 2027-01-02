import type { DecabillNotificationContext } from '@forepath/decabill/frontend/util-contributor-host';
import {
  type ContributorNotices,
  type NotificationLink,
  notificationParam,
  type ServerNotificationEvent,
} from '@forepath/shared/frontend/util-contributor-ui';

import { formatDomainDate } from '../utils/domain-dates.utils';
import { domainsPage } from '../utils/domain-urls.utils';

import { domainProblemLabel } from './domain-manager.labels';

/** Live notifications of the Domain add-on: orders, renewals and the end of domains. */
export function domainManagerNotices(context: DecabillNotificationContext): ContributorNotices {
  const list = (): string[] => domainsPage(context.isStaff());
  const link = (event: ServerNotificationEvent): NotificationLink => {
    const id = notificationParam(event, 'domainId');

    return { commands: id ? [...list(), id] : list() };
  };
  const name = (event: ServerNotificationEvent): string => notificationParam(event, 'name');
  const until = (event: ServerNotificationEvent): string => formatDomainDate(notificationParam(event, 'expiresAt'));
  const reason = (event: ServerNotificationEvent): string =>
    domainProblemLabel(notificationParam(event, 'errorCode')) ?? '';

  return {
    events: {
      'domain.activated': {
        title: $localize`:@@domain-manager-noticeActivatedTitle:Domain active`,
        message: (event) =>
          $localize`:@@domain-manager-noticeActivatedMessage:The domain ${name(event)}:domain: is active.`,
        link,
      },
      'domain.failed': {
        title: $localize`:@@domain-manager-noticeFailedTitle:Domain order refused`,
        message: (event) =>
          $localize`:@@domain-manager-noticeFailedMessage:The domain ${name(event)}:domain: could not be ordered. ${reason(event)}:reason:`,
        link,
      },
      'domain.renewed': {
        title: $localize`:@@domain-manager-noticeRenewedTitle:Domain renewed`,
        message: (event) =>
          $localize`:@@domain-manager-noticeRenewedMessage:The domain ${name(event)}:domain: is renewed until ${until(event)}:date:.`,
        link,
      },
      'domain.renewal_failed': {
        title: $localize`:@@domain-manager-noticeRenewalFailedTitle:Domain not renewed`,
        message: (event) =>
          $localize`:@@domain-manager-noticeRenewalFailedMessage:The domain ${name(event)}:domain: could not be renewed yet. It expires on ${until(event)}:date:.`,
        link,
      },
      'domain.expiring': {
        title: $localize`:@@domain-manager-noticeExpiringTitle:Domain expires soon`,
        message: (event) =>
          $localize`:@@domain-manager-noticeExpiringMessage:The domain ${name(event)}:domain: is not renewed and expires on ${until(event)}:date:.`,
        link,
      },
      'domain.expired': {
        title: $localize`:@@domain-manager-noticeExpiredTitle:Domain expired`,
        message: (event) =>
          $localize`:@@domain-manager-noticeExpiredMessage:The domain ${name(event)}:domain: has expired.`,
        link,
      },
      'domain.verification_required': {
        title: $localize`:@@domain-manager-noticeVerificationTitle:Confirm the domain owner`,
        message: (event) =>
          $localize`:@@domain-manager-noticeVerificationMessage:The registry sent an email to the owner of ${name(event)}:domain:. Open the link in it, or the domain may be switched off.`,
        link,
      },
      'domain.transfer_out': {
        title: $localize`:@@domain-manager-noticeTransferOutTitle:Domain moved away`,
        message: (event) =>
          $localize`:@@domain-manager-noticeTransferOutMessage:The domain ${name(event)}:domain: was moved to another registrar.`,
        link,
      },
      'domain.ended': {
        title: $localize`:@@domain-manager-noticeEndedTitle:Domain contract ended`,
        message: (event) =>
          $localize`:@@domain-manager-noticeEndedMessage:The contract for the domain ${name(event)}:domain: has ended. It is not renewed any more.`,
        link,
      },
    },
  };
}
