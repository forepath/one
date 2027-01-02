import { ALERT_SIGNAL_UNITS } from '../constants/alert-signals.constants';
import type { AlertDataset, AlertDatasetRef, AlertRuleInput, AlertSignal } from '../types/alert-manager.types';
import type { AlertRuleForm } from '../types/alert-rule-form.types';

import { datasetKey } from './alert-datasets.utils';

const MEGABYTE = 1024 ** 2;

/** Datasets every service has, for forms without the catalog of a service. */
export function signalDatasets(): AlertDataset[] {
  return (Object.keys(ALERT_SIGNAL_UNITS) as AlertSignal[]).map((signal) => ({
    ref: { kind: 'signal', signal },
    label: signal,
    group: null,
    unit: ALERT_SIGNAL_UNITS[signal],
    current: null,
  }));
}

/** General server values plus everything the example service offers. */
export function mergedDatasets(catalog: readonly AlertDataset[]): AlertDataset[] {
  const known = new Set(catalog.map((entry) => datasetKey(entry.ref)));

  return [...catalog, ...signalDatasets().filter((entry) => !known.has(datasetKey(entry.ref)))];
}

export function unitOf(ref: AlertDatasetRef, catalog: readonly AlertDataset[]): string | null {
  if (ref.kind === 'signal') return ALERT_SIGNAL_UNITS[ref.signal] ?? null;

  if (ref.kind === 'meter' && ref.measure === 'included_percent') return 'percent';

  return catalog.find((entry) => datasetKey(entry.ref) === datasetKey(ref))?.unit ?? null;
}

/** Bytes are entered in megabytes. */
export function thresholdFactor(unit: string | null): number {
  return unit === 'bytes' || unit === 'bytes_per_second' ? MEGABYTE : 1;
}

/** Unit shown at the threshold fields. */
export function thresholdUnit(unit: string | null): string {
  switch (unit) {
    case 'percent':
      return '%';
    case 'bytes':
      return 'MB';
    case 'bytes_per_second':
      return 'MB/s';
    case 'ops_per_second':
    case 'packets_per_second':
      return '1/s';
    case 'seconds':
      return 's';
    case 'count':
    case 'load':
    case null:
      return '';
    default:
      return unit;
  }
}

export function ruleForm(
  rule: (Omit<AlertRuleInput, 'condition'> & { id?: string; condition: unknown; unit?: string | null }) | null,
  catalog: readonly AlertDataset[] = [],
): AlertRuleForm {
  const condition = (rule?.condition ?? null) as AlertRuleInput['condition'] | null;
  const dataset = condition?.dataset ?? catalog[0]?.ref ?? { kind: 'signal', signal: 'cpu_percent' };
  const unit = unitOf(dataset, catalog) ?? rule?.unit ?? null;
  const factor = thresholdFactor(unit);

  return {
    ...(rule?.id ? { id: rule.id } : {}),
    name: rule?.name ?? '',
    severity: rule?.severity ?? 'warning',
    dataset,
    unit,
    aggregation: condition?.aggregation ?? 'avg',
    windowMinutes: condition?.windowMinutes ?? 15,
    comparator: condition?.comparator ?? 'gt',
    threshold: condition ? condition.threshold / factor : '',
    recoveryThreshold: condition?.recoveryThreshold === undefined ? '' : condition.recoveryThreshold / factor,
    forMinutes: condition?.forMinutes ?? 5,
    noData: condition?.noData ?? 'ignore',
    receivers: !rule?.channelIds ? 'default' : rule.channelIds.length > 0 ? 'selected' : 'none',
    channelIds: rule?.channelIds ?? [],
    reminderMinutes: rule?.reminderMinutes ?? '',
    enabled: rule?.enabled ?? true,
  };
}

/** Number of a field (German decimal comma allowed), or null. */
export function numberOf(value: string | number): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;

  const text = value.trim().replace(',', '.');
  const parsed = Number(text);

  return text && Number.isFinite(parsed) ? parsed : null;
}

/** The recovery value has to be on the normal side of the threshold. */
export function isRecoveryValid(form: AlertRuleForm): boolean {
  if (String(form.recoveryThreshold).trim() === '') return true;

  const [threshold, recovery] = [numberOf(form.threshold), numberOf(form.recoveryThreshold)];

  if (threshold === null || recovery === null) return recovery !== null;

  return form.comparator === 'gt' || form.comparator === 'gte' ? recovery <= threshold : recovery >= threshold;
}

export function isRuleFormValid(form: AlertRuleForm): boolean {
  return (
    !!form.name.trim() &&
    numberOf(form.threshold) !== null &&
    isRecoveryValid(form) &&
    (form.receivers !== 'selected' || form.channelIds.length > 0)
  );
}

export function ruleInput(form: AlertRuleForm): AlertRuleInput & { id?: string } {
  const factor = thresholdFactor(form.unit);
  const recovery = numberOf(form.recoveryThreshold);

  return {
    ...(form.id ? { id: form.id } : {}),
    name: form.name.trim(),
    severity: form.severity,
    condition: {
      type: 'metric',
      dataset: form.dataset,
      aggregation: form.aggregation,
      windowMinutes: Number(form.windowMinutes),
      comparator: form.comparator,
      threshold: (numberOf(form.threshold) ?? 0) * factor,
      ...(recovery === null ? {} : { recoveryThreshold: recovery * factor }),
      forMinutes: Number(form.forMinutes),
      noData: form.noData,
    },
    channelIds: form.receivers === 'default' ? null : form.receivers === 'none' ? [] : form.channelIds,
    reminderMinutes: form.reminderMinutes === '' ? null : Number(form.reminderMinutes),
    enabled: form.enabled,
  };
}

/** Fixed choices plus the stored value, when it was set to something else through the API. */
export function withCurrent(options: readonly number[], current: string | number): number[] {
  const value = Number(current);

  return current === '' || options.includes(value) ? [...options] : [...options, value].sort((a, b) => a - b);
}
