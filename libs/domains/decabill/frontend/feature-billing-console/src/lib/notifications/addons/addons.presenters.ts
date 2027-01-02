import type { ServerNotificationEvent } from '@forepath/shared/frontend/data-access-notification-center';
import {
  notificationParam,
  type NotificationFormat,
  type NotificationPresenter,
} from '@forepath/shared/frontend/feature-notification-center';

import type { collectContributorNotificationPresenters } from '../../contributors/contributor-ui.registry';
import type { DecabillNotificationPresenters } from '../decabill-notification.types';
import type { NotificationLinks } from '../notification-links.types';
import { addonNameOf } from '../notification-texts.utils';

type Contributed = ReturnType<typeof collectContributorNotificationPresenters>;

/** Plain-text default message of a module notice in the console language. */
function noticeDefaultMessage(event: ServerNotificationEvent, locale: string): string {
  const messages = event.defaultMessage;
  const preferred = locale.toLowerCase().startsWith('de') ? messages?.de : messages?.en;

  return (preferred || messages?.en || messages?.de || '').trim();
}

function textOf(
  value: NotificationPresenter['title'],
  event: ServerNotificationEvent,
  format: NotificationFormat,
): string {
  return typeof value === 'function' ? value(event, format) : value;
}

/** Notices of add-ons. Each add-on can bring the words of its own notices. */
export function addonsPresenters(links: NotificationLinks, contributed: Contributed): DecabillNotificationPresenters {
  const sourceOf = (event: ServerNotificationEvent): string => {
    const moduleKey = notificationParam(event, 'moduleKey') || event.source;

    return contributed.sources[moduleKey] ?? moduleKey;
  };

  return {
    'addon.action_performed': {
      title: (event) => sourceOf(event),
      message: (event) =>
        $localize`:@@decabillNotifications-addonActionFailedMessage:The action "${notificationParam(event, 'action')}:action:" on ${notificationParam(event, 'resourceType')}:resource: failed.`,
      link: links.service,
    },
    'addon.collection_failed': {
      title: $localize`:@@decabillNotifications-addonCollectionFailedTitle:Add-on status unavailable`,
      message: (event) =>
        $localize`:@@decabillNotifications-addonCollectionFailedMessage:${addonNameOf(event)}:addon: could not read the state of a service.`,
      link: links.adminService,
    },
    'addon.notice': {
      title: (event, format) => {
        const presenter = contributed.notices[notificationParam(event, 'code')];

        return presenter ? textOf(presenter.title, event, format) : sourceOf(event);
      },
      message: (event, format) => {
        const presenter = contributed.notices[notificationParam(event, 'code')];

        return presenter
          ? textOf(presenter.message, event, format)
          : noticeDefaultMessage(event, format.locale) ||
              $localize`:@@decabillNotifications-addonNoticeFallbackMessage:${sourceOf(event)}:module: reported: ${notificationParam(event, 'code')}:code:`;
      },
      link: (event) => contributed.notices[notificationParam(event, 'code')]?.link?.(event) ?? links.service(event),
      severity: (event) => contributed.notices[notificationParam(event, 'code')]?.severity?.(event) ?? event.severity,
    },
  };
}
