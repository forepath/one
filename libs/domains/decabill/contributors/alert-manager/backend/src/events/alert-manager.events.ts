import type { AlertSeverity } from '@forepath/decabill/backend/util-contributor-host';
import { event, eventKey } from '@forepath/shared/backend/util-contributors';

import { ALERT_CHANNEL_CODE_EMAIL, ALERT_MESSAGE_EMAIL } from '../constants/alert-emails.constants';
import {
  ALERT_EMAIL_EVENT_CODE,
  ALERT_EMAIL_EVENT_MESSAGE,
  ALERT_EVENT_RESOLVED,
  ALERT_EVENT_TRIGGERED,
} from '../constants/alert-manager.constants';
import {
  AlertChannelCodePayload,
  AlertChannelMessagePayload,
  AlertResolvedPayload,
  AlertTriggeredPayload,
} from '../dto/alert-events.dto';

/** An alert stays open in the consoles until it ends. */
export const alertOpenKey = eventKey('alert', 'alertId');

const SCOPE = 'alerts:read';
const PARAMS = [
  'subscriptionId',
  'itemId',
  'serviceName',
  'alertId',
  'ruleId',
  'ruleName',
  'ruleNameDe',
  'value',
  'threshold',
  'unit',
] as const;

export const ALERT_EVENTS = [
  event(ALERT_EVENT_TRIGGERED, {
    payload: AlertTriggeredPayload,
    scope: SCOPE,
    webhook: true,
    notice: {
      audience: 'customer',
      // Alerts on a notice of an add-on stay quiet: the notice itself already shows.
      severity: (data) => (data['noticeCode'] ? null : (data['severity'] as AlertSeverity)),
      params: PARAMS,
      resolveKey: alertOpenKey,
    },
  }),
  event(ALERT_EVENT_RESOLVED, {
    payload: AlertResolvedPayload,
    scope: SCOPE,
    webhook: true,
    notice: {
      audience: 'customer',
      severity: (data) => (!data['noticeCode'] && data['reason'] === 'recovered' ? 'success' : null),
      params: PARAMS,
      resolves: alertOpenKey,
    },
  }),
  // The add-on sends these emails itself, each to exactly one address
  event(ALERT_EMAIL_EVENT_MESSAGE, {
    payload: AlertChannelMessagePayload,
    scope: SCOPE,
    webhook: false,
    email: ALERT_MESSAGE_EMAIL,
  }),
  event(ALERT_EMAIL_EVENT_CODE, {
    payload: AlertChannelCodePayload,
    scope: SCOPE,
    webhook: false,
    email: ALERT_CHANNEL_CODE_EMAIL,
  }),
];
