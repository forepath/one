import { formatBillingDate } from '@forepath/decabill/frontend/ui-billing-format';
import type {
  NotificationLink,
  ServerNotificationEvent,
} from '@forepath/shared/frontend/data-access-notification-center';
import { notificationParam } from '@forepath/shared/frontend/feature-notification-center';

import type {
  DecabillNotificationContext,
  DecabillNotificationPresenters,
} from '../../notifications/decabill-notification.types';
import { contributorPageLink } from '../contributor-ui.registry';

import { DOMAINS_PAGE_ID } from './domain-manager.constants';
import { domainProblemLabel } from './registered-domains.util';

/** Live notifications of the Domain add-on: orders, renewals and the end of domains. */
export function domainManagerNotificationPresenters(
  context: DecabillNotificationContext,
): DecabillNotificationPresenters {
  const list = (): string[] => contributorPageLink(context.isStaff() ? 'admin' : 'customer', DOMAINS_PAGE_ID);
  const link = (event: ServerNotificationEvent): NotificationLink => {
    const id = notificationParam(event, 'domainId');

    return { commands: id ? [...list(), id] : list() };
  };
  const name = (event: ServerNotificationEvent): string => notificationParam(event, 'name') ?? '';
  const until = (event: ServerNotificationEvent): string =>
    formatBillingDate(notificationParam(event, 'expiresAt'), '-');
  const reason = (event: ServerNotificationEvent): string =>
    domainProblemLabel(notificationParam(event, 'errorCode') ?? 'rejected') ?? '';

  return {
    'domain.activated': {
      title: $localize`:@@decabillNotifications-domainActivatedTitle:Domain active`,
      message: (event) =>
        $localize`:@@decabillNotifications-domainActivatedMessage:The domain ${name(event)}:domain: is active.`,
      link,
    },
    'domain.failed': {
      title: $localize`:@@decabillNotifications-domainFailedTitle:Domain order refused`,
      message: (event) =>
        $localize`:@@decabillNotifications-domainFailedMessage:The domain ${name(event)}:domain: could not be ordered. ${reason(event)}:reason:`,
      link,
    },
    'domain.renewed': {
      title: $localize`:@@decabillNotifications-domainRenewedTitle:Domain renewed`,
      message: (event) =>
        $localize`:@@decabillNotifications-domainRenewedMessage:The domain ${name(event)}:domain: is renewed until ${until(event)}:date:.`,
      link,
    },
    'domain.renewal_failed': {
      title: $localize`:@@decabillNotifications-domainRenewalFailedTitle:Domain not renewed`,
      message: (event) =>
        $localize`:@@decabillNotifications-domainRenewalFailedMessage:The domain ${name(event)}:domain: could not be renewed yet. It expires on ${until(event)}:date:.`,
      link,
    },
    'domain.expiring': {
      title: $localize`:@@decabillNotifications-domainExpiringTitle:Domain expires soon`,
      message: (event) =>
        $localize`:@@decabillNotifications-domainExpiringMessage:The domain ${name(event)}:domain: is not renewed and expires on ${until(event)}:date:.`,
      link,
    },
    'domain.expired': {
      title: $localize`:@@decabillNotifications-domainExpiredTitle:Domain expired`,
      message: (event) =>
        $localize`:@@decabillNotifications-domainExpiredMessage:The domain ${name(event)}:domain: has expired.`,
      link,
    },
    'domain.verification_required': {
      title: $localize`:@@decabillNotifications-domainVerificationTitle:Confirm the domain owner`,
      message: (event) =>
        $localize`:@@decabillNotifications-domainVerificationMessage:The registry sent an email to the owner of ${name(event)}:domain:. Open the link in it, or the domain may be switched off.`,
      link,
    },
    'domain.transfer_out': {
      title: $localize`:@@decabillNotifications-domainTransferOutTitle:Domain moved away`,
      message: (event) =>
        $localize`:@@decabillNotifications-domainTransferOutMessage:The domain ${name(event)}:domain: was moved to another registrar.`,
      link,
    },
    'domain.ended': {
      title: $localize`:@@decabillNotifications-domainEndedTitle:Domain contract ended`,
      message: (event) =>
        $localize`:@@decabillNotifications-domainEndedMessage:The contract for the domain ${name(event)}:domain: has ended. It is not renewed any more.`,
      link,
    },
  };
}
