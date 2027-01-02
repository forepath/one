import type { AlertMetricCondition } from '@forepath/decabill/backend/util-contributor-host';

import { ALERT_DEFAULT_RULES } from '../constants/alert-default-rules.constants';

import {
  isUpper,
  normalizeAlertCondition,
  normalizeAlertDataset,
  normalizeDeclaredRule,
  rangeForWindow,
  sameCondition,
  sameSource,
  signalUnit,
} from './alert-condition.utils';

const condition: AlertMetricCondition = {
  type: 'metric',
  dataset: { kind: 'signal', signal: 'cpu_percent' },
  aggregation: 'avg',
  windowMinutes: 15,
  comparator: 'gt',
  threshold: 90,
  recoveryThreshold: 80,
  forMinutes: 10,
  noData: 'ignore',
};

describe('alert conditions', () => {
  it('keeps known fields only', () => {
    expect(normalizeAlertCondition({ ...condition, dataset: { ...condition.dataset, extra: 1 }, extra: 1 })).toEqual(
      condition,
    );
  });

  it.each([
    ['no object', null],
    ['unknown type', { type: 'x' }],
    ['a notice from outside', { type: 'notice', code: 'antivirus.daemon_inactive' }],
    ['unknown signal', { ...condition, dataset: { kind: 'signal', signal: 'x' } }],
    ['unknown dataset', { ...condition, dataset: { kind: 'x' } }],
    ['missing dataset', { ...condition, dataset: undefined }],
    ['threshold as text', { ...condition, threshold: '90' }],
    ['endless threshold', { ...condition, threshold: Infinity }],
    ['too short window', { ...condition, windowMinutes: 1 }],
    ['fractional duration', { ...condition, forMinutes: 1.5 }],
    ['recovery above an upper threshold', { ...condition, recoveryThreshold: 95 }],
    ['recovery below a lower threshold', { ...condition, comparator: 'lt', recoveryThreshold: 80 }],
    ['control characters', { ...condition, dataset: { kind: 'module', moduleKey: 'x', datasetKey: 'a\nb' } }],
    [
      'object keys',
      { ...condition, dataset: { kind: 'chart', sourceKey: '__proto__', chartKey: 'a', seriesKey: 'b' } },
    ],
  ])('refuses %s', (_name, raw) => {
    expect(() => normalizeAlertCondition(raw)).toThrow();
  });

  it('reads every kind of dataset', () => {
    for (const ref of [
      { kind: 'chart', sourceKey: 'hetzner', chartKey: 'cpu', seriesKey: 'cpu' },
      { kind: 'module', moduleKey: 'container-manager', datasetKey: 'web/1:memory' },
      { kind: 'meter', meterKey: 'traffic', measure: 'included_percent' },
    ]) {
      expect(normalizeAlertDataset(ref)).toEqual(ref);
    }

    expect(signalUnit({ kind: 'meter', meterKey: 'traffic', measure: 'included_percent' })).toBe('percent');
    expect(signalUnit({ kind: 'meter', meterKey: 'traffic', measure: 'value' })).toBeNull();
  });

  it('drops unusable declarations of modules', () => {
    const rule = { key: 'x', name: { en: 'A', de: 'B' }, severity: 'info', condition } as const;

    expect(normalizeDeclaredRule(rule)).toMatchObject({ key: 'x', condition });
    expect(normalizeDeclaredRule({ ...rule, condition: { type: 'notice', code: 'a.b' } })).not.toBeNull();
    expect(normalizeDeclaredRule({ ...rule, key: 'Not valid' })).toBeNull();
    expect(normalizeDeclaredRule({ ...rule, name: undefined as never })).toBeNull();
    expect(normalizeDeclaredRule({ ...rule, condition: { ...condition, threshold: NaN } })).toBeNull();
    expect(ALERT_DEFAULT_RULES.every((entry) => normalizeDeclaredRule(entry) !== null)).toBe(true);
  });

  it('compares conditions regardless of the key order', () => {
    expect(sameCondition(condition, Object.fromEntries(Object.entries(condition).reverse()) as never)).toBe(true);
    expect(sameCondition(condition, { ...condition, threshold: 91 })).toBe(false);
  });

  it('asks for a range that covers the window', () => {
    expect([5, 55, 56, 1380, 1381].map(rangeForWindow)).toEqual(['1h', '1h', '24h', '24h', '7d']);
  });
});

describe('conditions', () => {
  it('get their defaults', () => {
    const { forMinutes: _forMinutes, noData: _noData, recoveryThreshold: _recovery, ...short } = condition;

    expect(normalizeAlertCondition(short)).toEqual({ ...short, forMinutes: 0, noData: 'ignore' });
    expect(normalizeAlertCondition({ ...short, recoveryThreshold: null })).not.toHaveProperty('recoveryThreshold');
  });

  it('accept the limits of their times', () => {
    expect(normalizeAlertCondition({ ...condition, windowMinutes: 5, forMinutes: 1440 })).toBeTruthy();
    expect(normalizeAlertCondition({ ...condition, windowMinutes: 10_080 })).toBeTruthy();
    expect(() => normalizeAlertCondition({ ...condition, windowMinutes: 10_081 })).toThrow();
    expect(() => normalizeAlertCondition({ ...condition, forMinutes: 1441 })).toThrow();
  });

  it('know in which direction they watch', () => {
    expect((['gt', 'gte', 'lt', 'lte'] as const).map(isUpper)).toEqual([true, true, false, false]);
  });

  it('read from the same source regardless of chart and threshold', () => {
    const on = (dataset: AlertMetricCondition['dataset']) => ({ ...condition, dataset, threshold: 1 });
    const chart = (sourceKey: string, chartKey: string) =>
      on({ kind: 'chart', sourceKey, chartKey, seriesKey: 'x' } as const);

    expect(sameSource(chart('hetzner', 'cpu'), chart('hetzner', 'disk'))).toBe(true);
    expect(sameSource(chart('hetzner', 'cpu'), chart('vultr', 'cpu'))).toBe(false);
    expect(sameSource(condition, on({ kind: 'signal', signal: 'load1' }))).toBe(true);
    expect(sameSource(condition, chart('hetzner', 'cpu'))).toBe(false);
    expect(
      sameSource(
        on({ kind: 'module', moduleKey: 'a', datasetKey: 'x' }),
        on({ kind: 'module', moduleKey: 'b', datasetKey: 'x' }),
      ),
    ).toBe(false);
    expect(sameSource(condition, { type: 'notice', code: 'a.b' })).toBe(false);
  });

  it('name the unit of signals', () => {
    expect(signalUnit({ kind: 'signal', signal: 'network_in' })).toBe('bytes_per_second');
    expect(signalUnit({ kind: 'chart', sourceKey: 'a', chartKey: 'b', seriesKey: 'c' })).toBeNull();
  });
});
