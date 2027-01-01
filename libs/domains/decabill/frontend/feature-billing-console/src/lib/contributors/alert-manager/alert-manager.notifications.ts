import type { ServerNotificationEvent } from '@forepath/shared/frontend/data-access-notification-center';
import { notificationParam, type NotificationFormat } from '@forepath/shared/frontend/feature-notification-center';

import type {
  DecabillNotificationContext,
  DecabillNotificationPresenters,
} from '../../notifications/decabill-notification.types';

import { ALERTS_TAB_ID } from './alert-manager.constants';
import { alertValueText, localizedRuleName } from './alert-manager.labels';

/** Live notifications of the Alerts add-on. */
export function alertNotificationPresenters(context: DecabillNotificationContext): DecabillNotificationPresenters {
  const link = (event: ServerNotificationEvent) => context.serviceLink(event, ALERTS_TAB_ID);
  const rule = (event: ServerNotificationEvent, format: NotificationFormat) =>
    localizedRuleName(notificationParam(event, 'ruleName'), notificationParam(event, 'ruleNameDe'), format.locale);
  const service = (event: ServerNotificationEvent) => notificationParam(event, 'serviceName');

  return {
    'alert.triggered': {
      title: rule,
      message: (event) => {
        const raw = event.params?.['value'];
        const value = typeof raw === 'number' ? alertValueText(raw, notificationParam(event, 'unit') || null) : '';

        return value
          ? $localize`:@@decabillNotifications-alertTriggeredValue:Alert on ${service(event)}:service:, value ${value}:value:.`
          : $localize`:@@decabillNotifications-alertTriggeredMessage:Alert on ${service(event)}:service:.`;
      },
      link,
    },
    'alert.resolved': {
      title: rule,
      message: (event) =>
        $localize`:@@decabillNotifications-alertResolvedMessage:The alert on ${service(event)}:service: is over.`,
      link,
    },
  };
}
