import type { AlertChannelEntity } from '../entities/alert-channel.entity';
import type { AlertIncidentEntity } from '../entities/alert-incident.entity';
import type { AlertDeliveryError, AlertMessageKind } from '../types/alert-manager.types';
import type { AlertMessage } from '../types/alert-message.types';

/** A switched off or paused channel can still be tested; a test that arrives ends the pause. */
export function findAlertRefusal(channel: AlertChannelEntity, kind: AlertMessageKind): AlertDeliveryError | null {
  if (!channel.confirmedAt) return 'channel_unconfirmed';

  if (kind === 'test') return null;

  if (!channel.enabled) return 'channel_disabled';

  return channel.pausedUntil && channel.pausedUntil.getTime() > Date.now() ? 'channel_paused' : null;
}

/** Fixed codes: answers and network details of the receiver are not shown. */
export function alertDeliveryErrorOf(httpStatus: number | null, message: string | undefined): AlertDeliveryError {
  if (httpStatus) return 'rejected';

  if (message?.includes('timed out')) return 'timeout';

  return message?.startsWith('Webhook URL') && !message.includes('could not be resolved')
    ? 'address_refused'
    : 'unreachable';
}

/** What a message says about an alert; a test says nothing about one. */
export function toAlertMessage(kind: AlertMessageKind, incident: AlertIncidentEntity | null): AlertMessage {
  return {
    kind,
    incidentId: incident?.id ?? null,
    ruleName: incident?.ruleName ?? '',
    ruleNameDe: incident?.ruleNameDe ?? null,
    severity: incident?.severity ?? 'info',
    serviceName: incident?.serviceName ?? '',
    subscriptionId: incident?.subscriptionId ?? null,
    itemId: incident?.subscriptionItemId ?? null,
    value: incident?.value ?? null,
    threshold: incident?.threshold ?? null,
    unit: incident?.unit ?? null,
    startedAt: incident?.startedAt ?? new Date(),
    resolvedAt: kind === 'resolved' ? (incident?.resolvedAt ?? null) : null,
  };
}
