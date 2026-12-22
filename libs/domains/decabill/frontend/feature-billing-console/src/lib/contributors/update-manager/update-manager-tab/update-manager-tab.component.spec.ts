import { TestBed } from '@angular/core/testing';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { BehaviorSubject } from 'rxjs';

import { UpdateManagerFacade } from '../state/update-manager.facade';
import { OVERVIEW, RUN } from '../state/update-manager.test-fixtures';
import type { UpdateManagerOverview, UpdateManagerRun, UpdateManagerSelection } from '../update-manager.types';

import { UpdateManagerTabComponent } from './update-manager-tab.component';

describe('UpdateManagerTabComponent', () => {
  function setup(
    overview: UpdateManagerOverview | null,
    selected: UpdateManagerSelection | null,
    runs: UpdateManagerRun[] = [],
  ) {
    const notify = { success: jest.fn(), error: jest.fn(), info: jest.fn(), warning: jest.fn(), result: jest.fn() };
    const facade = {
      overview$: new BehaviorSubject(overview),
      runs$: new BehaviorSubject(runs),
      history$: new BehaviorSubject([]),
      historyError$: new BehaviorSubject(null),
      selected$: new BehaviorSubject(selected),
      runDetail$: new BehaviorSubject(
        selected?.type === 'run' ? { ...RUN, logTail: 'Setting up openssl\nERROR: boom\n' } : null,
      ),
      activeRun$: new BehaviorSubject(null),
      loadingOverview$: new BehaviorSubject(false),
      loadingHistory$: new BehaviorSubject(false),
      loadingRunDetail$: new BehaviorSubject(false),
      pendingAction$: new BehaviorSubject(null),
      actionError$: new BehaviorSubject<string | null>(null),
      runDetailError$: new BehaviorSubject<string | null>(null),
      rebootScheduledAt$: new BehaviorSubject(null),
      error$: new BehaviorSubject(null),
      enter: jest.fn(),
      clear: jest.fn(),
      select: jest.fn(),
      startTask: jest.fn(),
      reboot: jest.fn(),
      refresh: jest.fn(),
      dismissActionError: jest.fn(),
    };

    TestBed.configureTestingModule({
      imports: [UpdateManagerTabComponent],
      providers: [
        { provide: UpdateManagerFacade, useValue: facade },
        { provide: NotifyService, useValue: notify },
      ],
    });

    const fixture = TestBed.createComponent(UpdateManagerTabComponent);

    fixture.componentRef.setInput('subscriptionId', 'sub-1');
    fixture.componentRef.setInput('itemId', 'item-1');
    fixture.componentRef.setInput('adminMode', true);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    const byTestId = (id: string) => element.querySelector(`[data-testid="${id}"]`);

    return { fixture, facade, notify, element, byTestId, component: fixture.componentInstance };
  }

  it('toasts a task that could not be started and shows run load errors inline', () => {
    const { fixture, facade, notify, byTestId } = setup(OVERVIEW, { type: 'run', id: RUN.id }, [RUN]);

    facade.actionError$.next('Another task runs');
    facade.runDetailError$.next('Run not found');
    fixture.detectChanges();

    expect(notify.error).toHaveBeenCalledWith('Another task runs');
    expect(facade.dismissActionError).toHaveBeenCalled();
    expect(byTestId('update-manager-run-error')?.textContent).toContain('Run not found');
  });

  it('enters the store and shows the list full width when nothing is open', () => {
    const { facade, byTestId, element } = setup(OVERVIEW, null, [{ ...RUN, status: 'completed' }]);

    expect(facade.enter).toHaveBeenCalledWith('sub-1', 'item-1', true);
    expect(byTestId('update-manager-group-managers')).toBeTruthy();
    expect(byTestId('update-manager-group-runs')).toBeTruthy();
    expect(element.querySelectorAll('[data-testid="update-manager-row-manager"]').length).toBe(1);
    expect(byTestId('update-manager-panels')).toBeNull();

    // Pending updates are a counter chip at the row end (security pending: warning tone), not a state badge.
    const counter = byTestId('update-manager-row-counter');

    expect(counter?.textContent?.trim()).toBe('2');
    expect(counter?.closest('[fpclistitemactions]')).toBeTruthy();
  });

  it('shows the bordered info chip for counters without security updates', () => {
    const quiet = {
      ...OVERVIEW,
      managers: [{ ...OVERVIEW.managers[0], securityCount: 0 }],
    };
    const { byTestId } = setup(quiet, null);
    const counter = byTestId('update-manager-row-counter');

    expect(counter?.className).toContain('fpc-badge--info');
    expect(counter?.textContent?.trim()).toBe('2');
  });

  it('shows the system manager with updates, held packages, automatic updates and history', () => {
    const { byTestId, component, facade } = setup(
      {
        ...OVERVIEW,
        reboot: { required: true, packages: ['linux-image-x'] },
        tooling: { installed: false, installing: false },
      },
      { type: 'manager', id: 'apt' },
    );

    for (const id of [
      'update-manager-manager',
      'update-manager-updates',
      'update-manager-updates-table',
      'update-manager-held',
      'update-manager-automatic',
      'update-manager-history',
      'update-manager-reboot-required',
      'update-manager-no-tooling',
      'update-manager-upgrade-security',
    ]) {
      expect({ id, found: !!byTestId(id) }).toEqual({ id, found: true });
    }

    // While the add-on is active its tooling cannot be removed from the tab.
    expect(byTestId('update-manager-uninstall-tooling')).toBeNull();

    // Content-area header actions are icon-only (label as title / aria-label).
    for (const id of [
      'update-manager-upgrade-all',
      'update-manager-upgrade-security',
      'update-manager-check',
      'update-manager-reboot',
    ]) {
      const button = byTestId(id);

      expect({ id, text: button?.textContent?.trim() }).toEqual({ id, text: '' });
      expect(button?.querySelector('i.bi')).toBeTruthy();
    }

    component.installTooling();
    expect(facade.startTask).toHaveBeenCalledWith('install-tooling', { kind: 'install-tooling' });
  });

  it('asks before upgrades and reboots', () => {
    const { component, facade } = setup(OVERVIEW, { type: 'manager', id: 'apt' });

    component.upgradeAll(OVERVIEW.managers[0]);
    expect(component.confirmOpen()).toBe(true);
    component.confirm();
    expect(facade.startTask).toHaveBeenCalledWith('upgrade:apt:all', { kind: 'upgrade', manager: 'apt', scope: 'all' });

    component.rebootServer();
    component.confirm();
    expect(facade.reboot).toHaveBeenCalled();
  });

  it('sends typed packages from the dialog', () => {
    const { component, facade } = setup(OVERVIEW, { type: 'manager', id: 'apt' });

    component.openPackageModal('remove', 'apt');
    component.onPackageTextChange('htop, jq');
    expect(component.packageModalValid()).toBe(true);
    component.submitPackageModal();
    expect(facade.startTask).toHaveBeenCalledWith('remove:apt', {
      kind: 'remove',
      manager: 'apt',
      packages: ['htop', 'jq'],
    });
  });

  it('shows a task with its output', () => {
    const { byTestId } = setup(OVERVIEW, { type: 'run', id: 'run-1' }, [RUN]);

    expect(byTestId('update-manager-run')).toBeTruthy();
    expect(byTestId('update-manager-output')?.textContent).toContain('Setting up openssl');
  });
});
