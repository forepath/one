import type { FpcTableState } from '@forepath/shared/frontend/ui-components';

import type { AlertChannel, AlertIncident, AlertRule } from '../types/alert-manager.types';

import { deliveryErrorText } from './alert-errors.labels';

/** Icon of the state column. `suspended`: rules of a suspended service are not checked. */
export function ruleState(rule: AlertRule, suspended = false): FpcTableState {
  if (!rule.enabled) {
    return { label: $localize`:@@alert-manager-stateOff:Switched off`, tone: 'neutral', icon: 'slash-circle' };
  }

  if (suspended) {
    return { label: $localize`:@@alert-manager-statePaused:Paused`, tone: 'neutral', icon: 'pause-circle' };
  }

  if (rule.mutedUntil) {
    return rule.state === 'firing'
      ? { label: $localize`:@@alert-manager-stateFiringMuted:Active, muted`, tone: rule.severity, icon: 'bell-slash' }
      : { label: $localize`:@@alert-manager-stateMuted:Muted`, tone: 'neutral', icon: 'bell-slash' };
  }

  switch (rule.state) {
    case 'firing':
      return { label: $localize`:@@alert-manager-stateFiring:Active`, tone: rule.severity, icon: 'bell-fill' };
    case 'pending':
      return {
        label: $localize`:@@alert-manager-statePending:Threshold reached, waiting for the duration`,
        tone: 'info',
        icon: 'hourglass-split',
      };
    case 'ok':
      return rule.condition.type === 'metric' && rule.lastValue === null
        ? { label: $localize`:@@alert-manager-stateNoValue:No values yet`, tone: 'neutral', icon: 'question-circle' }
        : { label: $localize`:@@alert-manager-stateOk:Everything in order`, tone: 'success' };
  }
}

export function incidentState(incident: Pick<AlertIncident, 'status' | 'severity'>): FpcTableState {
  return incident.status === 'firing'
    ? { label: $localize`:@@alert-manager-stateFiring:Active`, tone: incident.severity, icon: 'bell-fill' }
    : { label: $localize`:@@alert-manager-incidentResolved:Ended`, tone: 'success' };
}

export function channelState(channel: AlertChannel): FpcTableState {
  if (!channel.confirmed) {
    return {
      label: $localize`:@@alert-manager-channelUnconfirmed:Waiting for confirmation`,
      tone: 'warning',
      icon: 'hourglass-split',
    };
  }

  if (!channel.enabled) {
    return { label: $localize`:@@alert-manager-stateOff:Switched off`, tone: 'neutral', icon: 'slash-circle' };
  }

  if (channel.pausedUntil) {
    const time = new Date(channel.pausedUntil).toLocaleTimeString($localize.locale, {
      hour: '2-digit',
      minute: '2-digit',
    });

    return {
      label: $localize`:@@alert-manager-channelPaused:Paused until ${time}:time: because several messages in a row failed`,
      tone: 'warning',
      icon: 'pause-circle',
    };
  }

  switch (channel.lastStatus) {
    case 'failed':
      return { label: deliveryErrorText(channel.lastError), tone: 'danger' };
    case 'skipped':
      return { label: deliveryErrorText(channel.lastError), tone: 'warning' };
    default:
      return { label: $localize`:@@alert-manager-channelReady:Ready`, tone: 'success' };
  }
}
