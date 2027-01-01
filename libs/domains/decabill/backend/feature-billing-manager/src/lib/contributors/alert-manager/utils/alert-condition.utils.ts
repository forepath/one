import { BadRequestException } from '@nestjs/common';

import {
  ALERT_AGGREGATIONS,
  ALERT_COMPARATORS,
  ALERT_RULE_KEY_PATTERN,
  ALERT_SEVERITIES,
  ALERT_SIGNAL_UNITS,
  ALERT_SIGNALS,
  type AlertComparator,
  type AlertCondition,
  type AlertDatasetRef,
  type AlertMetricCondition,
  type DeclaredAlertRule,
} from '../../../metrics/alert-rules.types';
import type { MetricRange } from '../../../metrics/service-metrics.types';
import {
  ALERT_MAX_FOR_MINUTES,
  ALERT_MAX_WINDOW_MINUTES,
  ALERT_MIN_WINDOW_MINUTES,
  ALERT_NAME_MAX_LENGTH,
} from '../constants/alert-manager.constants';

const SOURCE_KEY_PATTERN = /^[a-z0-9][a-z0-9_.-]{0,99}$/i;
const SERIES_KEY_PATTERN = /^[a-z0-9][a-z0-9_.-]{0,63}$/;
const NOTICE_CODE_PATTERN = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/;
const MAX_THRESHOLD = 1e18;

function invalid(message: string): never {
  throw new BadRequestException({ statusCode: 400, error: 'Bad Request', code: 'invalid_condition', message });
}

function pick<T extends string>(value: unknown, allowed: readonly T[], field: string): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : invalid(`${field} is not valid`);
}

function text(value: unknown, pattern: RegExp, field: string): string {
  return typeof value === 'string' && pattern.test(value) ? value : invalid(`${field} is not valid`);
}

function finite(value: unknown, field: string): number {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= MAX_THRESHOLD
    ? value
    : invalid(`${field} must be a number`);
}

function minutes(value: unknown, min: number, max: number, field: string): number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max
    ? value
    : invalid(`${field} must be between ${min} and ${max} minutes`);
}

export function normalizeAlertDataset(raw: unknown): AlertDatasetRef {
  if (!raw || typeof raw !== 'object') invalid('dataset is required');

  const value = raw as Record<string, unknown>;

  switch (value['kind']) {
    case 'signal':
      return { kind: 'signal', signal: pick(value['signal'], ALERT_SIGNALS, 'signal') };
    case 'chart':
      return {
        kind: 'chart',
        sourceKey: text(value['sourceKey'], SOURCE_KEY_PATTERN, 'sourceKey'),
        chartKey: text(value['chartKey'], SERIES_KEY_PATTERN, 'chartKey'),
        seriesKey: text(value['seriesKey'], SERIES_KEY_PATTERN, 'seriesKey'),
      };

    case 'module': {
      const datasetKey = value['datasetKey'];

      if (
        typeof datasetKey !== 'string' ||
        !datasetKey.trim() ||
        datasetKey.length > 300 ||
        // eslint-disable-next-line no-control-regex
        /[\u0000-\u001f\u007f]/.test(datasetKey)
      ) {
        invalid('datasetKey is not valid');
      }

      return { kind: 'module', moduleKey: text(value['moduleKey'], SOURCE_KEY_PATTERN, 'moduleKey'), datasetKey };
    }

    case 'meter':
      return {
        kind: 'meter',
        meterKey: text(value['meterKey'], SOURCE_KEY_PATTERN, 'meterKey'),
        measure: pick(value['measure'], ['value', 'included_percent'] as const, 'measure'),
      };
    default:
      return invalid('dataset kind is not valid');
  }
}

/** Checked copy with known fields only; 400 `invalid_condition` otherwise. Notices are for predefined rules only. */
export function normalizeAlertCondition(raw: unknown, options: { allowNotice?: boolean } = {}): AlertCondition {
  if (!raw || typeof raw !== 'object') invalid('condition is required');

  const value = raw as Record<string, unknown>;

  if (value['type'] === 'notice' && options.allowNotice) {
    return { type: 'notice', code: text(value['code'], NOTICE_CODE_PATTERN, 'code') };
  }

  if (value['type'] !== 'metric') invalid('condition type is not valid');

  const comparator = pick(value['comparator'], ALERT_COMPARATORS, 'comparator');
  const threshold = finite(value['threshold'], 'threshold');
  const recovery = value['recoveryThreshold'];
  const condition: AlertMetricCondition = {
    type: 'metric',
    dataset: normalizeAlertDataset(value['dataset']),
    aggregation: pick(value['aggregation'], ALERT_AGGREGATIONS, 'aggregation'),
    windowMinutes: minutes(
      value['windowMinutes'],
      ALERT_MIN_WINDOW_MINUTES,
      ALERT_MAX_WINDOW_MINUTES,
      'The time window',
    ),
    comparator,
    threshold,
    forMinutes: minutes(value['forMinutes'] ?? 0, 0, ALERT_MAX_FOR_MINUTES, 'The duration'),
    noData: value['noData'] === undefined ? 'ignore' : pick(value['noData'], ['ignore', 'alert'] as const, 'noData'),
  };

  if (recovery !== undefined && recovery !== null) {
    const recoveryThreshold = finite(recovery, 'recoveryThreshold');

    // Beyond the threshold it would never recover, or recover while still over it.
    if (isUpper(comparator) ? recoveryThreshold > threshold : recoveryThreshold < threshold) {
      invalid('The recovery value must be on the normal side of the threshold');
    }

    condition.recoveryThreshold = recoveryThreshold;
  }

  return condition;
}

export function isUpper(comparator: AlertComparator): boolean {
  return comparator === 'gt' || comparator === 'gte';
}

/** Declared rule of a module, or null when it is not usable (rules of plugins are not trusted). */
export function normalizeDeclaredRule(rule: DeclaredAlertRule): DeclaredAlertRule | null {
  try {
    if (
      !ALERT_RULE_KEY_PATTERN.test(rule.key) ||
      !ALERT_SEVERITIES.includes(rule.severity) ||
      !rule.name?.en?.trim() ||
      !rule.name?.de?.trim()
    ) {
      return null;
    }

    return {
      ...rule,
      name: {
        en: rule.name.en.trim().slice(0, ALERT_NAME_MAX_LENGTH),
        de: rule.name.de.trim().slice(0, ALERT_NAME_MAX_LENGTH),
      },
      condition: normalizeAlertCondition(rule.condition, { allowNotice: true }),
    };
  } catch {
    return null;
  }
}

/** Metrics range that covers the window (with room for sources with a coarse resolution). */
export function rangeForWindow(windowMinutes: number): MetricRange {
  if (windowMinutes <= 55) return '1h';

  return windowMinutes <= 23 * 60 ? '24h' : '7d';
}

export function signalUnit(dataset: AlertDatasetRef): string | null {
  if (dataset.kind === 'signal') return ALERT_SIGNAL_UNITS[dataset.signal];

  return dataset.kind === 'meter' && dataset.measure === 'included_percent' ? 'percent' : null;
}

/** Whether both conditions read their values from the same place. */
export function sameSource(a: AlertCondition, b: AlertCondition): boolean {
  return sourceOf(a) === sourceOf(b);
}

function sourceOf(condition: AlertCondition): string {
  if (condition.type !== 'metric') return condition.type;

  const { dataset } = condition;

  if (dataset.kind === 'chart') return `chart:${dataset.sourceKey}`;

  return dataset.kind === 'module' ? `module:${dataset.moduleKey}` : dataset.kind;
}

/** Same rule for the state (name, severity and receivers do not restart it). */
export function sameCondition(a: AlertCondition, b: AlertCondition): boolean {
  return canonical(a) === canonical(b);
}

function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, entry: unknown) =>
    entry && typeof entry === 'object' && !Array.isArray(entry)
      ? Object.fromEntries(Object.entries(entry).sort(([a], [b]) => a.localeCompare(b)))
      : entry,
  );
}
