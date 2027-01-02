import { PROVIDER_LABELS } from '@agenstra/notifications-api';
import {
  type ContributorNotices,
  notificationParam,
  type ServerNotificationEvent,
} from '@forepath/shared/frontend/util-contributor-ui';

/** The text of the provider in the language of the console, or its code when it sent none. */
function messageOf(event: ServerNotificationEvent, locale: string): string {
  const { de, en } = event.defaultMessage ?? {};
  const text = ((locale.toLowerCase().startsWith('de') ? de : en) || en || de || '').trim();

  return (
    text || $localize`:@@agenstraNotifications-providerNoticeFallback:Notice ${notificationParam(event, 'code')}:code:`
  );
}

/** Words for the notices of providers. */
export function providerNotices(): ContributorNotices {
  return {
    events: {
      'provider.notice': {
        title: (event) => {
          const key = notificationParam(event, 'providerKey') || event.source;

          return PROVIDER_LABELS[key] ?? key;
        },
        message: (event, format) => messageOf(event, format.locale),
        link: (event) => {
          const clientId = notificationParam(event, 'clientId');

          return clientId ? { commands: ['/clients', clientId] } : null;
        },
      },
    },
  };
}
