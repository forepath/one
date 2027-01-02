import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';

import { createAlertService, OVERVIEW, provideAlertManagerTesting, RULE } from '../../testing/alert-manager.testing';
import type { AlertDataset, AlertRule } from '../../types/alert-manager.types';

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
  const service = createAlertService();
  const notify = { success: jest.fn(), error: jest.fn() };

  function setup(rule: AlertRule | null) {
    jest.clearAllMocks();
    service['listDatasets'].mockReturnValue(of([CPU, TRAFFIC]));
    service['saveRule'].mockReturnValue(of(RULE));
    TestBed.configureTestingModule({
      imports: [AlertRuleModalComponent],
      providers: provideAlertManagerTesting(service, { notify }),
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
    expect(service['saveRule']).toHaveBeenCalledWith(
      OVERVIEW,
      null,
      expect.objectContaining({ name: 'Traffic', condition: expect.objectContaining({ threshold: 5 }) }),
      false,
    );
    expect(modal.open()).toBe(false);
  });

  it('stays open with the reason when saving fails', () => {
    const modal = setup(RULE).componentInstance;

    service['saveRule'].mockReturnValue(throwError(() => ({ error: { code: 'too_many_rules' } })));
    modal.save();
    expect(modal.open()).toBe(true);
    expect(modal.error()).toContain('maximum number of alerts');
  });

  it('shows predefined alerts read-only and reported conditions without fields', () => {
    const fixture = setup({ ...RULE, origin: 'predefined', condition: { type: 'notice', code: 'x' } });

    expect(fixture.componentInstance.locked()).toBe(true);
    expect(service['listDatasets']).not.toHaveBeenCalled();
    expect(document.querySelector('[data-testid="alert-rule-fields"]')).toBeNull();
    expect(document.querySelector('[data-testid="alert-rule-save"]')).toBeNull();
  });

  it('offers the values of the service, and the general ones while it does not answer', () => {
    const modal = setup(null).componentInstance;

    expect(modal.datasets()).toEqual([CPU, TRAFFIC]);
    TestBed.resetTestingModule();
    service['listDatasets'].mockReturnValue(throwError(() => new Error('x')));
    TestBed.configureTestingModule({ providers: provideAlertManagerTesting(service, { notify }) });

    const fixture = TestBed.createComponent(AlertRuleModalComponent);

    fixture.componentRef.setInput('overview', OVERVIEW);
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();
    expect(fixture.componentInstance.datasets()).toHaveLength(8);
    expect(fixture.componentInstance.error()).toBeNull();
  });
});
