import { TestBed } from '@angular/core/testing';

import { RULE } from '../../testing/alert-manager.testing';
import type { AlertDataset } from '../../types/alert-manager.types';
import { ruleForm } from '../../utils/alert-rule-form.utils';

import { AlertRuleFieldsComponent } from './alert-rule-fields.component';

const TRAFFIC: AlertDataset = {
  ref: { kind: 'meter', meterKey: 'traffic', measure: 'value' },
  label: 'Traffic',
  group: null,
  unit: 'GB',
  current: 3,
};
const CPU: AlertDataset = {
  ref: { kind: 'signal', signal: 'cpu_percent' },
  label: 'CPU',
  group: null,
  unit: 'percent',
  current: 12,
};

describe('AlertRuleFieldsComponent', () => {
  function setup(form = ruleForm(RULE), datasets = [CPU, TRAFFIC]) {
    const fixture = TestBed.createComponent(AlertRuleFieldsComponent);

    fixture.componentRef.setInput('form', form);
    fixture.componentRef.setInput('idPrefix', 'x');
    fixture.componentRef.setInput('datasets', datasets);
    fixture.detectChanges();

    return fixture.componentInstance;
  }

  it('groups the values and clears a threshold of another unit', () => {
    const fields = setup();

    expect(fields.groups().map((group) => [group.label, group.options.map((option) => option.label)])).toEqual([
      ['Server', ['CPU usage (12%)']],
      ['Usage', ['Traffic (3 GB)']],
    ]);
    fields.setDataset('meter:traffic:value');
    expect(fields.form()).toMatchObject({ unit: 'GB', threshold: '' });
    expect(fields.withUnit('Threshold')).toBe('Threshold (GB)');
  });

  it('keeps a value selectable that the service does not report at the moment', () => {
    expect(
      setup(ruleForm(RULE), [TRAFFIC])
        .groups()
        .map((group) => group.label),
    ).toEqual(['Usage', 'Currently without values']);
  });
});
