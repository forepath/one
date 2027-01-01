import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from '@forepath/identity/frontend';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { of, throwError } from 'rxjs';

import { AlertManagerService } from '../alert-manager.service';
import { INCIDENT, OVERVIEW, RULE } from '../alert-manager.spec-data';
import type { AlertServiceOverview } from '../alert-manager.types';

import { AlertsTabComponent } from './alerts-tab.component';

describe('AlertsTabComponent', () => {
  const ref = { subscriptionId: 'sub-1', itemId: 'item-1' };
  let service: Record<string, jest.Mock>;
  let notify: { success: jest.Mock; error: jest.Mock };

  function setup(overview: Partial<AlertServiceOverview> = {}) {
    service = {
      overview: jest.fn(() => of({ ...OVERVIEW, ...overview })),
      datasets: jest.fn(() => of([])),
      saveRule: jest.fn(() => of(RULE)),
      deleteRule: jest.fn(() => of(undefined)),
      setRuleEnabled: jest.fn(() => of(RULE)),
      muteRule: jest.fn(() => of(RULE)),
      incidents: jest.fn(() => of({ items: [INCIDENT], total: 1 })),
      assignPreset: jest.fn(() => of({})),
      applyPresetUpdate: jest.fn(() => of({})),
      detachPreset: jest.fn(() => of({})),
    };
    notify = { success: jest.fn(), error: jest.fn() };
    TestBed.configureTestingModule({
      imports: [AlertsTabComponent],
      providers: [
        provideRouter([]),
        { provide: AlertManagerService, useValue: service },
        { provide: NotifyService, useValue: notify },
        { provide: AuthService, useValue: { listUsers: jest.fn(() => of([])), getUser: jest.fn(() => of(null)) } },
      ],
    });

    const fixture = TestBed.createComponent(AlertsTabComponent);

    fixture.componentRef.setInput('subscriptionId', 'sub-1');
    fixture.componentRef.setInput('itemId', 'item-1');
    fixture.detectChanges();

    return { fixture, tab: fixture.componentInstance, element: fixture.nativeElement as HTMLElement };
  }

  const actions = (tab: AlertsTabComponent, rule = RULE) => tab.rowMenu(rule).map((item) => item.id);

  it('lists the alerts and switches one off', () => {
    const { element, tab } = setup();

    expect(element.textContent).toContain('CPU high');
    expect(element.textContent).toContain('CPU usage above 90%');
    expect(element.textContent).toContain('Default channel');
    tab.setEnabled(RULE, true);
    expect(service['setRuleEnabled']).not.toHaveBeenCalled();
    tab.setEnabled(RULE, false);
    expect(service['setRuleEnabled']).toHaveBeenCalledWith(ref, 'rule-1', false, false);
    expect(service['overview']).toHaveBeenCalledTimes(2);
  });

  it('offers changes only for own alerts', () => {
    const { tab, fixture } = setup();

    expect(actions(tab)).toEqual(['edit', 'mute', 'delete']);
    expect(actions(tab, { ...RULE, origin: 'predefined', mutedUntil: '2027-01-01' })).toEqual(['view', 'unmute']);

    tab.openRule({ ...RULE, origin: 'predefined' });
    fixture.detectChanges();
    expect(document.querySelector('[data-testid="alert-rule-form"]')).not.toBeNull();
    expect(document.querySelector('[data-testid="alert-rule-save"]')).toBeNull();
  });

  it('creates an alert in the modal', () => {
    const { tab, fixture } = setup();

    tab.openRule(null);
    fixture.detectChanges();
    expect(service['datasets']).toHaveBeenCalled();
    expect(document.querySelector('[data-testid="alert-rule-save"]')).not.toBeNull();
  });

  it('mutes, unmutes and deletes', () => {
    const { tab } = setup();

    tab.onRowAction(RULE, 'mute');
    expect(tab.muteOpen()).toBe(true);
    tab.muteFor = '240';
    tab.mute();
    expect(service['muteRule']).toHaveBeenCalledWith(ref, 'rule-1', 240, false);
    tab.onRowAction(RULE, 'unmute');
    expect(service['muteRule']).toHaveBeenLastCalledWith(ref, 'rule-1', null, false);
    tab.onRowAction(RULE, 'delete');
    tab.confirmDelete();
    expect(service['deleteRule']).toHaveBeenCalledWith(ref, 'rule-1', false);
  });

  it('is read-only while the service is suspended', () => {
    const { tab, element } = setup({ suspended: true });

    expect(element.textContent).toContain('The service is suspended');
    expect(tab.rowMenu(RULE).every((item) => item.disabled)).toBe(true);
    tab.openRule(null);
    expect(tab.ruleOpen()).toBe(false);
  });

  it('says that server values are still missing, and reports errors', () => {
    const { tab, element } = setup({ hostMetrics: null });

    expect(element.querySelector('[data-testid="alerts-no-values"]')).not.toBeNull();
    service['setRuleEnabled'].mockReturnValue(throwError(() => ({ error: { code: 'too_many_rules' } })));
    tab.setEnabled(RULE, false);
    expect(notify.error).toHaveBeenCalledWith(expect.stringContaining('maximum number of alerts'));
  });

  it('shows the history of the service', () => {
    const { tab, fixture, element } = setup();

    tab.setView('history');
    fixture.detectChanges();
    TestBed.tick();
    fixture.detectChanges();
    expect(service['incidents']).toHaveBeenCalledWith(expect.objectContaining({ itemId: 'item-1', offset: 0 }), false);
    expect(element.textContent).toContain('Not sent');
  });

  it('applies, adds and removes presets', () => {
    const { tab, fixture, element } = setup();

    tab.setView('presets');
    fixture.detectChanges();
    expect(element.querySelector('[data-testid="alert-preset-update-available"]')).not.toBeNull();

    const presets = fixture.debugElement.query(
      (node) => node.name === 'framework-alert-service-presets',
    ).componentInstance;

    presets.onRowAction(OVERVIEW.presets[0], 'apply');
    expect(service['applyPresetUpdate']).toHaveBeenCalledWith('preset-1', 'item-1', false);
    presets.onRowAction(OVERVIEW.presets[0], 'remove');
    presets.remove(false);
    expect(service['detachPreset']).toHaveBeenCalledWith('preset-1', 'item-1', false, false);
    presets.openAdd();
    presets.add();
    expect(service['assignPreset']).toHaveBeenCalledWith('preset-2', ['item-1'], false);
  });
});
