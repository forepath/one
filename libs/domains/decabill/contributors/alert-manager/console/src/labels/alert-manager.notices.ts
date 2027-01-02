import type { DecabillNotificationContext } from '@forepath/decabill/frontend/util-contributor-host';
import {
  type ContributorNotices,
  type NotificationFormat,
  notificationParam,
  type NotificationPresenter,
  type ServerNotificationEvent,
} from '@forepath/shared/frontend/util-contributor-ui';

import { ALERTS_TAB_ID } from '../constants/alert-manager.constants';
import { localizedRuleName } from '../utils/alert-rule-name.utils';
import { alertValueText } from '../utils/alert-values.utils';

/** Words of alerts that start and end. */
export function alertNotices(context: DecabillNotificationContext): ContributorNotices {
  const link: NotificationPresenter['link'] = (event) => context.serviceLink(event, ALERTS_TAB_ID);
  const rule = (event: ServerNotificationEvent, format: NotificationFormat): string =>
    localizedRuleName(notificationParam(event, 'ruleName'), notificationParam(event, 'ruleNameDe'), format.locale);
  const service = (event: ServerNotificationEvent): string => notificationParam(event, 'serviceName');

  return {
    events: {
      'alert.triggered': {
        title: rule,
        message: (event) => {
          const raw = event.params?.['value'];
          const value = typeof raw === 'number' ? alertValueText(raw, notificationParam(event, 'unit') || null) : '';

          return value
            ? $localize`:@@alert-manager-noticeTriggeredValue:Alert on ${service(event)}:service:, value ${value}:value:.`
            : $localize`:@@alert-manager-noticeTriggeredMessage:Alert on ${service(event)}:service:.`;
        },
        link,
      },
      'alert.resolved': {
        title: rule,
        message: (event) =>
          $localize`:@@alert-manager-noticeResolvedMessage:The alert on ${service(event)}:service: is over.`,
        link,
      },
    },
  };
}
