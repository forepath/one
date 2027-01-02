import { RULE } from '../testing/alert-manager.testing';
import type { AlertDataset } from '../types/alert-manager.types';

import {
  isRecoveryValid,
  isRuleFormValid,
  mergedDatasets,
  numberOf,
  ruleForm,
  ruleInput,
  signalDatasets,
  thresholdUnit,
  unitOf,
  withCurrent,
} from './alert-rule-form.utils';

describe('alert rule form', () => {
  const valid = () => ({ ...ruleForm(null), name: 'CPU', threshold: '90' });

  it('round-trips a stored alert', () => {
    const { id, ...input } = ruleInput(ruleForm(RULE));

    expect(id).toBe('rule-1');
    expect(input).toEqual({
      name: 'CPU high',
      severity: 'warning',
      condition: { ...RULE.condition, noData: 'ignore' },
      channelIds: null,
      reminderMinutes: null,
      enabled: true,
    });
  });

  it('enters bytes in megabytes', () => {
    const form = ruleForm({
      ...RULE,
      unit: 'bytes_per_second',
      condition: { ...RULE.condition, dataset: { kind: 'signal', signal: 'network_in' }, threshold: 5 * 1024 ** 2 },
    });

    expect(form.threshold).toBe(5);
    expect(thresholdUnit(form.unit)).toBe('MB/s');
    expect(ruleInput(form).condition.threshold).toBe(5 * 1024 ** 2);
  });

  it('reads numbers with a decimal comma', () => {
    expect(['1,5', ' 2 ', '', 'x', 3].map(numberOf)).toEqual([1.5, 2, null, null, 3]);
  });

  it('needs a name, a threshold and receivers', () => {
    expect(isRuleFormValid(valid())).toBe(true);
    expect(isRuleFormValid({ ...valid(), name: ' ' })).toBe(false);
    expect(isRuleFormValid({ ...valid(), threshold: '' })).toBe(false);
    expect(isRuleFormValid({ ...valid(), receivers: 'selected' })).toBe(false);
    expect(isRuleFormValid({ ...valid(), receivers: 'selected', channelIds: ['a'] })).toBe(true);
  });

  it('accepts a recovery value only on the normal side', () => {
    expect(isRecoveryValid({ ...valid(), recoveryThreshold: '80' })).toBe(true);
    expect(isRecoveryValid({ ...valid(), recoveryThreshold: '95' })).toBe(false);
    expect(isRecoveryValid({ ...valid(), comparator: 'lt', recoveryThreshold: '95' })).toBe(true);
    expect(isRecoveryValid({ ...valid(), recoveryThreshold: 'x' })).toBe(false);
  });

  it('maps the receivers', () => {
    expect(ruleInput(valid()).channelIds).toBeNull();
    expect(ruleInput({ ...valid(), receivers: 'none', channelIds: ['a'] }).channelIds).toEqual([]);
    expect(ruleInput({ ...valid(), receivers: 'selected', channelIds: ['a'] }).channelIds).toEqual(['a']);
    expect(ruleForm({ ...RULE, channelIds: [] }).receivers).toBe('none');
  });

  it('knows the units of signals, meters and the catalog', () => {
    const ref = { kind: 'meter', meterKey: 'traffic', measure: 'value' } as const;
    const catalog: AlertDataset[] = [{ ref, label: 'Traffic', group: null, unit: 'GB', current: null }];

    expect(unitOf(ref, catalog)).toBe('GB');
    expect(unitOf({ ...ref, measure: 'included_percent' }, [])).toBe('percent');
    expect(unitOf(ref, [])).toBeNull();
    expect(signalDatasets()).toHaveLength(8);
  });

  it('adds the values of a service to the general ones only once', () => {
    const ref = { kind: 'meter', meterKey: 'traffic', measure: 'value' } as const;
    const merged = mergedDatasets([{ ref, label: 'Traffic', group: null, unit: 'GB', current: 1 }]);

    expect(merged).toHaveLength(9);
    expect(mergedDatasets(signalDatasets())).toHaveLength(8);
  });

  it('keeps a value that is not among the choices', () => {
    expect(withCurrent([5, 15], 7)).toEqual([5, 7, 15]);
    expect(withCurrent([5, 15], '15')).toEqual([5, 15]);
    expect(withCurrent([5, 15], '')).toEqual([5, 15]);
  });
});
