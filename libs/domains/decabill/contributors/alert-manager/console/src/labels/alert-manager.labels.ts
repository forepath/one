import type {
  AlertAggregation,
  AlertChannel,
  AlertChannelKind,
  AlertComparator,
  AlertCondition,
  AlertDataset,
  AlertDatasetRef,
  AlertRule,
  AlertSeverity,
  AlertSignal,
} from '../types/alert-manager.types';
import { datasetKey } from '../utils/alert-datasets.utils';
import { alertValueText } from '../utils/alert-values.utils';

export function signalLabels(): Record<AlertSignal, string> {
  return {
    cpu_percent: $localize`:@@alert-manager-signalCpu:CPU usage`,
    memory_percent: $localize`:@@alert-manager-signalMemory:Memory usage`,
    disk_percent: $localize`:@@alert-manager-signalDisk:Disk usage`,
    load1: $localize`:@@alert-manager-signalLoad1:Load (1 minute)`,
    load5: $localize`:@@alert-manager-signalLoad5:Load (5 minutes)`,
    load15: $localize`:@@alert-manager-signalLoad15:Load (15 minutes)`,
    network_in: $localize`:@@alert-manager-signalNetworkIn:Incoming traffic`,
    network_out: $localize`:@@alert-manager-signalNetworkOut:Outgoing traffic`,
  };
}

export function severityLabels(): Record<AlertSeverity, string> {
  return {
    info: $localize`:@@alert-manager-severityInfo:Notice`,
    warning: $localize`:@@alert-manager-severityWarning:Warning`,
    danger: $localize`:@@alert-manager-severityDanger:Critical`,
  };
}

export function aggregationLabels(): Record<AlertAggregation, string> {
  return {
    avg: $localize`:@@alert-manager-aggregationAvg:Average`,
    max: $localize`:@@alert-manager-aggregationMax:Highest value`,
    min: $localize`:@@alert-manager-aggregationMin:Lowest value`,
    last: $localize`:@@alert-manager-aggregationLast:Latest value`,
  };
}

export function comparatorLabels(): Record<AlertComparator, string> {
  return {
    gt: $localize`:@@alert-manager-comparatorGt:above`,
    gte: $localize`:@@alert-manager-comparatorGte:at or above`,
    lt: $localize`:@@alert-manager-comparatorLt:below`,
    lte: $localize`:@@alert-manager-comparatorLte:at or below`,
  };
}

export function channelKindLabels(): Record<AlertChannelKind, string> {
  return {
    login_email: $localize`:@@alert-manager-kindLoginEmail:Login email`,
    email: $localize`:@@alert-manager-kindEmail:Email`,
    webhook: $localize`:@@alert-manager-kindWebhook:Webhook`,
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

    return days === 1 ? $localize`:@@alert-manager-oneDay:1 day` : $localize`:@@alert-manager-days:${days}:count: days`;
  }

  if (minutes % 60 === 0 && minutes >= 60) {
    const hours = minutes / 60;

    return hours === 1
      ? $localize`:@@alert-manager-oneHour:1 hour`
      : $localize`:@@alert-manager-hours:${hours}:count: hours`;
  }

  return $localize`:@@alert-manager-minutes:${minutes}:count: minutes`;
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
    ? $localize`:@@alert-manager-includedPercent:${label}:meter: (share of the included usage)`
    : label;
}

export function conditionText(condition: AlertCondition, unit: string | null): string {
  if (condition.type === 'notice') {
    return $localize`:@@alert-manager-noticeCondition:Reported by the add-on`;
  }

  const value = alertValueText(condition.threshold, unit);

  return `${datasetLabel(condition.dataset)} ${comparatorLabels()[condition.comparator]} ${value}`;
}

export function originText(rule: Pick<AlertRule, 'origin' | 'originName'>): string {
  const name = rule.originName;

  switch (rule.origin) {
    case 'predefined':
      return name
        ? $localize`:@@alert-manager-originPredefinedBy:Predefined (${name}:name:)`
        : $localize`:@@alert-manager-originPredefined:Predefined`;
    case 'preset':
      return name
        ? $localize`:@@alert-manager-originPresetOf:Preset (${name}:name:)`
        : $localize`:@@alert-manager-originPreset:Preset`;
    case 'own':
      return $localize`:@@alert-manager-originOwn:Own`;
  }
}

export function endReasonText(reason: string | null): string {
  switch (reason) {
    case 'recovered':
      return $localize`:@@alert-manager-endRecovered:Back to normal`;
    case 'rule_disabled':
      return $localize`:@@alert-manager-endDisabled:Alert switched off`;
    case 'rule_changed':
      return $localize`:@@alert-manager-endChanged:Alert changed`;
    case 'rule_deleted':
      return $localize`:@@alert-manager-endDeleted:Alert deleted`;
    case 'unavailable':
      return $localize`:@@alert-manager-endUnavailable:Add-on removed`;
    case 'service_ended':
      return $localize`:@@alert-manager-endService:Alerts switched off on the service`;
    default:
      return '';
  }
}
