import {
  ALERT_CHANNEL_KINDS,
  ALERT_CREATABLE_CHANNEL_KINDS,
  ALERT_DELIVERY_ERRORS,
  ALERT_DELIVERY_STATUSES,
  ALERT_END_REASONS,
  ALERT_INCIDENT_STATUSES,
  ALERT_MESSAGE_KINDS,
  ALERT_RULE_ORIGINS,
  ALERT_RULE_STATES,
} from '../constants/alert-manager.constants';

export type AlertChannelKind = (typeof ALERT_CHANNEL_KINDS)[number];
export type AlertCreatableChannelKind = (typeof ALERT_CREATABLE_CHANNEL_KINDS)[number];
export type AlertRuleOrigin = (typeof ALERT_RULE_ORIGINS)[number];
export type AlertRuleState = (typeof ALERT_RULE_STATES)[number];
export type AlertIncidentStatus = (typeof ALERT_INCIDENT_STATUSES)[number];
export type AlertEndReason = (typeof ALERT_END_REASONS)[number];
export type AlertMessageKind = (typeof ALERT_MESSAGE_KINDS)[number];
export type AlertDeliveryStatus = (typeof ALERT_DELIVERY_STATUSES)[number];
export type AlertDeliveryError = (typeof ALERT_DELIVERY_ERRORS)[number];
