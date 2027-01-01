import { TestBed } from '@angular/core/testing';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { of, throwError } from 'rxjs';

import { AlertManagerService } from '../alert-manager.service';
import { OVERVIEW, RULE } from '../alert-manager.spec-data';
import type { AlertDataset, AlertRule } from '../alert-manager.types';
import { AlertRuleFieldsComponent } from '../alert-rule-fields/alert-rule-fields.component';
import { ruleForm } from '../alert-rule-form.utils';

import { AlertRuleModalComponent } from './alert-rule-modal.component';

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

describe('AlertRuleModalComponent', () => {
  const service = { datasets: jest.fn(), saveRule: jest.fn() };
  const notify = { success: jest.fn(), error: jest.fn() };

  function setup(rule: AlertRule | null) {
    jest.clearAllMocks();
    service.datasets.mockReturnValue(of([CPU, TRAFFIC]));
    service.saveRule.mockReturnValue(of(RULE));
    TestBed.configureTestingModule({
      imports: [AlertRuleModalComponent],
      providers: [
        { provide: AlertManagerService, useValue: service },
        { provide: NotifyService, useValue: notify },
      ],
    });

    const fixture = TestBed.createComponent(AlertRuleModalComponent);

    fixture.componentRef.setInput('overview', OVERVIEW);
    fixture.componentRef.setInput('rule', rule);
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();

    return fixture;
  }

  it('creates an alert and closes', () => {
    const modal = setup(null).componentInstance;

    expect(modal.canSave()).toBe(false);
    Object.assign(modal.form, { name: 'Traffic', threshold: '5' });
    modal.save();
    expect(service.saveRule).toHaveBeenCalledWith(
      OVERVIEW,
      null,
      expect.objectContaining({ name: 'Traffic', condition: expect.objectContaining({ threshold: 5 }) }),
      false,
    );
    expect(modal.open()).toBe(false);
  });

  it('stays open with the reason when saving fails', () => {
    const modal = setup(RULE).componentInstance;

    service.saveRule.mockReturnValue(throwError(() => ({ error: { code: 'too_many_rules' } })));
    modal.save();
    expect(modal.open()).toBe(true);
    expect(modal.error()).toContain('maximum number of alerts');
  });

  it('shows predefined alerts read-only and reported conditions without fields', () => {
    const fixture = setup({ ...RULE, origin: 'predefined', condition: { type: 'notice', code: 'x' } });

    expect(fixture.componentInstance.locked()).toBe(true);
    expect(service.datasets).not.toHaveBeenCalled();
    expect(document.querySelector('[data-testid="alert-rule-fields"]')).toBeNull();
    expect(document.querySelector('[data-testid="alert-rule-save"]')).toBeNull();
  });
});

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
