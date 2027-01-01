import type { HttpErrorResponse } from '@angular/common/http';
import type { MetricUnit } from '@forepath/decabill/frontend/data-access-billing-console';
import type { FpcTableState } from '@forepath/shared/frontend/ui-components';

import { formatMetricValue } from '../../service-detail-page/service-metrics-section/service-metrics.format';

import type {
  AlertAggregation,
  AlertChannel,
  AlertChannelKind,
  AlertComparator,
  AlertCondition,
  AlertDataset,
  AlertDatasetRef,
  AlertIncident,
  AlertRule,
  AlertSeverity,
  AlertSignal,
} from './alert-manager.types';

const METRIC_UNITS: ReadonlySet<string> = new Set<MetricUnit>([
  'percent',
  'bytes',
  'bytes_per_second',
  'ops_per_second',
  'packets_per_second',
  'count',
  'seconds',
  'load',
]);

/** Value in the unit of its dataset; other units are labels of usage meters. */
export function alertValueText(value: number | null, unit: string | null): string {
  if (value === null) return '';

  if (unit && METRIC_UNITS.has(unit)) return formatMetricValue(unit as MetricUnit, value);

  const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(value);

  return unit ? `${number} ${unit}` : number;
}

export function signalLabels(): Record<AlertSignal, string> {
  return {
    cpu_percent: $localize`:@@featureAlerts-signalCpu:CPU usage`,
    memory_percent: $localize`:@@featureAlerts-signalMemory:Memory usage`,
    disk_percent: $localize`:@@featureAlerts-signalDisk:Disk usage`,
    load1: $localize`:@@featureAlerts-signalLoad1:Load (1 minute)`,
    load5: $localize`:@@featureAlerts-signalLoad5:Load (5 minutes)`,
    load15: $localize`:@@featureAlerts-signalLoad15:Load (15 minutes)`,
    network_in: $localize`:@@featureAlerts-signalNetworkIn:Incoming traffic`,
    network_out: $localize`:@@featureAlerts-signalNetworkOut:Outgoing traffic`,
  };
}

export function severityLabels(): Record<AlertSeverity, string> {
  return {
    info: $localize`:@@featureAlerts-severityInfo:Notice`,
    warning: $localize`:@@featureAlerts-severityWarning:Warning`,
    danger: $localize`:@@featureAlerts-severityDanger:Critical`,
  };
}

export function aggregationLabels(): Record<AlertAggregation, string> {
  return {
    avg: $localize`:@@featureAlerts-aggregationAvg:Average`,
    max: $localize`:@@featureAlerts-aggregationMax:Highest value`,
    min: $localize`:@@featureAlerts-aggregationMin:Lowest value`,
    last: $localize`:@@featureAlerts-aggregationLast:Latest value`,
  };
}

export function comparatorLabels(): Record<AlertComparator, string> {
  return {
    gt: $localize`:@@featureAlerts-comparatorGt:above`,
    gte: $localize`:@@featureAlerts-comparatorGte:at or above`,
    lt: $localize`:@@featureAlerts-comparatorLt:below`,
    lte: $localize`:@@featureAlerts-comparatorLte:at or below`,
  };
}

export function channelKindLabels(): Record<AlertChannelKind, string> {
  return {
    login_email: $localize`:@@featureAlerts-kindLoginEmail:Login email`,
    email: $localize`:@@featureAlerts-kindEmail:Email`,
    webhook: $localize`:@@featureAlerts-kindWebhook:Webhook`,
    slack: 'Slack',
    discord: 'Discord',
    teams: 'Microsoft Teams',
  };
}

export function channelName(channel: Pick<AlertChannel, 'kind' | 'name'>): string {
  return channel.kind === 'login_email' ? channelKindLabels().login_email : channel.name;
}

export function durationText(minutes: number): string {
  if (minutes % 1440 === 0 && minutes >= 1440) {
    const days = minutes / 1440;

    return days === 1 ? $localize`:@@featureAlerts-oneDay:1 day` : $localize`:@@featureAlerts-days:${days}:count: days`;
  }

  if (minutes % 60 === 0 && minutes >= 60) {
    const hours = minutes / 60;

    return hours === 1
      ? $localize`:@@featureAlerts-oneHour:1 hour`
      : $localize`:@@featureAlerts-hours:${hours}:count: hours`;
  }

  return $localize`:@@featureAlerts-minutes:${minutes}:count: minutes`;
}

/** Identity of a dataset, also the value in the select. */
export function datasetKey(ref: AlertDatasetRef): string {
  switch (ref.kind) {
    case 'signal':
      return `signal:${ref.signal}`;
    case 'chart':
      return `chart:${ref.sourceKey}:${ref.chartKey}:${ref.seriesKey}`;
    case 'module':
      return `module:${ref.moduleKey}:${ref.datasetKey}`;
    case 'meter':
      return `meter:${ref.meterKey}:${ref.measure}`;
  }
}

/** Name of a dataset; without the catalog of a service from its keys. */
export function datasetLabel(ref: AlertDatasetRef, catalog: readonly AlertDataset[] = []): string {
  if (ref.kind === 'signal') return signalLabels()[ref.signal] ?? ref.signal;

  const known = catalog.find((entry) => datasetKey(entry.ref) === datasetKey(ref));
  const label =
    known?.label ??
    (ref.kind === 'chart'
      ? `${ref.chartKey}: ${ref.seriesKey}`
      : ref.kind === 'module'
        ? ref.datasetKey
        : ref.meterKey);

  return ref.kind === 'meter' && ref.measure === 'included_percent'
    ? $localize`:@@featureAlerts-includedPercent:${label}:meter: (share of the included usage)`
    : label;
}

export function conditionText(condition: AlertCondition, unit: string | null): string {
  if (condition.type === 'notice') {
    return $localize`:@@featureAlerts-noticeCondition:Reported by the add-on`;
  }

  const value = alertValueText(condition.threshold, unit);

  return `${datasetLabel(condition.dataset)} ${comparatorLabels()[condition.comparator]} ${value}`;
}

/** Predefined rules are declared in both languages; all others have one name. */
export function localizedRuleName(name: string, nameDe: string | null, locale: string): string {
  return (locale.toLowerCase().startsWith('de') && nameDe) || name;
}

export function originText(rule: Pick<AlertRule, 'origin' | 'originName'>): string {
  const name = rule.originName;

  switch (rule.origin) {
    case 'predefined':
      return name
        ? $localize`:@@featureAlerts-originPredefinedBy:Predefined (${name}:name:)`
        : $localize`:@@featureAlerts-originPredefined:Predefined`;
    case 'preset':
      return name
        ? $localize`:@@featureAlerts-originPresetOf:Preset (${name}:name:)`
        : $localize`:@@featureAlerts-originPreset:Preset`;
    case 'own':
      return $localize`:@@featureAlerts-originOwn:Own`;
  }
}

/** Icon of the state column. `suspended`: rules of a suspended service are not checked. */
export function ruleState(rule: AlertRule, suspended = false): FpcTableState {
  if (!rule.enabled) {
    return { label: $localize`:@@featureAlerts-stateOff:Switched off`, tone: 'neutral', icon: 'slash-circle' };
  }

  if (suspended) {
    return { label: $localize`:@@featureAlerts-statePaused:Paused`, tone: 'neutral', icon: 'pause-circle' };
  }

  if (rule.mutedUntil) {
    return rule.state === 'firing'
      ? { label: $localize`:@@featureAlerts-stateFiringMuted:Active, muted`, tone: rule.severity, icon: 'bell-slash' }
      : { label: $localize`:@@featureAlerts-stateMuted:Muted`, tone: 'neutral', icon: 'bell-slash' };
  }

  switch (rule.state) {
    case 'firing':
      return { label: $localize`:@@featureAlerts-stateFiring:Active`, tone: rule.severity, icon: 'bell-fill' };
    case 'pending':
      return {
        label: $localize`:@@featureAlerts-statePending:Threshold reached, waiting for the duration`,
        tone: 'info',
        icon: 'hourglass-split',
      };
    case 'ok':
      return rule.condition.type === 'metric' && rule.lastValue === null
        ? { label: $localize`:@@featureAlerts-stateNoValue:No values yet`, tone: 'neutral', icon: 'question-circle' }
        : { label: $localize`:@@featureAlerts-stateOk:Everything in order`, tone: 'success' };
  }
}

export function incidentState(incident: Pick<AlertIncident, 'status' | 'severity'>): FpcTableState {
  return incident.status === 'firing'
    ? { label: $localize`:@@featureAlerts-stateFiring:Active`, tone: incident.severity, icon: 'bell-fill' }
    : { label: $localize`:@@featureAlerts-incidentResolved:Ended`, tone: 'success' };
}

export function endReasonText(reason: string | null): string {
  switch (reason) {
    case 'recovered':
      return $localize`:@@featureAlerts-endRecovered:Back to normal`;
    case 'rule_disabled':
      return $localize`:@@featureAlerts-endDisabled:Alert switched off`;
    case 'rule_changed':
      return $localize`:@@featureAlerts-endChanged:Alert changed`;
    case 'rule_deleted':
      return $localize`:@@featureAlerts-endDeleted:Alert deleted`;
    case 'unavailable':
      return $localize`:@@featureAlerts-endUnavailable:Add-on removed`;
    case 'service_ended':
      return $localize`:@@featureAlerts-endService:Alerts switched off on the service`;
    default:
      return '';
  }
}

/** Why a message was not delivered. */
export function deliveryErrorText(error: string | null): string {
  switch (error) {
    case 'rate_limited':
      return $localize`:@@featureAlerts-errorRateLimited:Too many messages within an hour`;
    case 'channel_disabled':
      return $localize`:@@featureAlerts-errorDisabled:The channel is switched off`;
    case 'channel_paused':
      return $localize`:@@featureAlerts-errorPaused:The channel is paused because several messages in a row failed`;
    case 'channel_unconfirmed':
      return $localize`:@@featureAlerts-errorUnconfirmed:The address is not confirmed`;
    case 'no_address':
      return $localize`:@@featureAlerts-errorNoAddress:No address`;
    case 'address_refused':
      return $localize`:@@featureAlerts-errorRefused:The address is not reachable from the internet`;
    case 'rejected':
      return $localize`:@@featureAlerts-errorRejected:The receiver rejected the message`;
    case 'timeout':
      return $localize`:@@featureAlerts-errorTimeout:The receiver did not answer in time`;
    case 'unreachable':
      return $localize`:@@featureAlerts-errorUnreachable:The receiver could not be reached`;
    default:
      return $localize`:@@featureAlerts-errorInternal:The message could not be sent`;
  }
}

export function channelState(channel: AlertChannel): FpcTableState {
  if (!channel.confirmed) {
    return {
      label: $localize`:@@featureAlerts-channelUnconfirmed:Waiting for confirmation`,
      tone: 'warning',
      icon: 'hourglass-split',
    };
  }

  if (!channel.enabled) {
    return { label: $localize`:@@featureAlerts-stateOff:Switched off`, tone: 'neutral', icon: 'slash-circle' };
  }

  if (channel.pausedUntil) {
    const time = new Date(channel.pausedUntil).toLocaleTimeString($localize.locale, {
      hour: '2-digit',
      minute: '2-digit',
    });

    return {
      label: $localize`:@@featureAlerts-channelPaused:Paused until ${time}:time: because several messages in a row failed`,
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
      return { label: $localize`:@@featureAlerts-channelReady:Ready`, tone: 'success' };
  }
}

/** Message of an API error in the console language where the code is known. */
export function alertErrorMessage(error: unknown): string {
  const body = (error as HttpErrorResponse)?.error as { code?: string; message?: string | string[] } | null;

  switch (body?.code) {
    case 'too_many_channels':
      return $localize`:@@featureAlerts-apiTooManyChannels:You have reached the maximum number of channels.`;
    case 'too_many_presets':
      return $localize`:@@featureAlerts-apiTooManyPresets:You have reached the maximum number of presets.`;
    case 'too_many_rules':
      return $localize`:@@featureAlerts-apiTooManyRules:The maximum number of alerts on a service would be exceeded.`;
    case 'rule_locked':
      return $localize`:@@featureAlerts-apiRuleLocked:This alert is predefined and can only be switched on or off.`;
    case 'login_channel':
      return $localize`:@@featureAlerts-apiLoginChannel:The login email cannot be deleted. Switch it off instead.`;
    case 'channel_unconfirmed':
      return $localize`:@@featureAlerts-apiUnconfirmed:Confirm the email address first.`;
    case 'code_recent':
      return $localize`:@@featureAlerts-apiCodeRecent:A code was sent just now. Try again in a moment.`;
    case 'address_check_busy':
      return $localize`:@@featureAlerts-apiAddressCheckBusy:Other addresses are being checked. Try again in a moment.`;
    case 'code_limit':
      return $localize`:@@featureAlerts-apiCodeLimit:Too many codes were requested. Try again later.`;
    case 'invalid_name':
      return $localize`:@@featureAlerts-apiInvalidName:Enter a name without line breaks and control characters.`;
    case 'code_invalid':
      return $localize`:@@featureAlerts-apiCodeInvalid:The code is not correct.`;
    case 'code_expired':
      return $localize`:@@featureAlerts-apiCodeExpired:The code is no longer valid. Request a new one.`;
    case 'address_refused':
      return $localize`:@@featureAlerts-apiAddressRefused:This address cannot be reached from the internet.`;
    case 'invalid_email':
      return $localize`:@@featureAlerts-apiInvalidEmail:Enter a valid email address.`;
    case 'invalid_url':
      return $localize`:@@featureAlerts-apiInvalidUrl:Enter a valid address that starts with https://.`;
  }

  if (Array.isArray(body?.message)) return body.message.join('\n');

  return body?.message || $localize`:@@featureAlerts-genericError:The request failed. Please try again.`;
}
