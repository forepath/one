import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService, IDENTITY_AUTH_ENVIRONMENT } from '@forepath/identity/frontend';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { of } from 'rxjs';

import { BackupManagerService } from '../backup-manager.service';
import type { BackupPlan, BackupServiceOverview } from '../backup-manager.types';
import { planForm, planInput } from '../backup-plan-modal/backup-plan-modal.component';

import { BackupsTabComponent } from './backups-tab.component';

const PLAN: BackupPlan = {
  ...planInput({ ...planForm(null), name: 'Nightly' }),
  id: 'plan-1',
  subscriptionId: 'sub-1',
  subscriptionItemId: 'item-1',
  effectiveTargetId: 'target-1',
  effectiveTargetName: 'Storage',
  state: 'ok',
  nextRunAt: null,
  lastRunAt: null,
  lastSuccessAt: null,
  lastError: null,
};
const OVERVIEW: BackupServiceOverview = {
  userId: 'user-1',
  subscriptionId: 'sub-1',
  subscriptionItemId: 'item-1',
  serviceName: 'web-1',
  hasTarget: true,
  toolsStatus: 'ready',
  containerManager: false,
  applicationStore: false,
  suspended: false,
  plans: [PLAN],
};

describe('BackupsTabComponent', () => {
  let service: Record<string, jest.Mock>;

  function setup(overview: Partial<BackupServiceOverview> = {}, adminMode = false) {
    service = {
      overview: jest.fn(() => of({ ...OVERVIEW, ...overview })),
      targets: jest.fn(() => of([])),
      runPlan: jest.fn(() => of({ id: 'run-1' })),
      deletePlan: jest.fn(() => of(undefined)),
      retrySetup: jest.fn(() => of(undefined)),
      backups: jest.fn(() => of({ items: [], total: 0 })),
      restores: jest.fn(() => of({ items: [], total: 0 })),
    };
    TestBed.configureTestingModule({
      imports: [BackupsTabComponent],
      providers: [
        provideRouter([]),
        { provide: BackupManagerService, useValue: service },
        { provide: NotifyService, useValue: { success: jest.fn(), error: jest.fn() } },
        { provide: AuthService, useValue: {} },
        { provide: IDENTITY_AUTH_ENVIRONMENT, useValue: { authentication: { type: 'users' } } },
      ],
    });

    const fixture = TestBed.createComponent(BackupsTabComponent);

    fixture.componentRef.setInput('subscriptionId', 'sub-1');
    fixture.componentRef.setInput('itemId', 'item-1');
    fixture.componentRef.setInput('adminMode', adminMode);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;

    return { fixture, tab: fixture.componentInstance, find: (id: string) => el.querySelector(`[data-testid="${id}"]`) };
  }

  it('lists the plans without warnings when everything is set up', () => {
    const { tab, find } = setup();

    expect(tab.plans()).toEqual([PLAN]);
    expect(find('backups-tab-header')?.textContent).toContain('Backups');
    expect(find('backups-no-target')).toBeNull();
    expect(find('backups-tools-failed')).toBeNull();
    expect(find('backup-recovery-kit-open')).not.toBeNull();
  });

  it('warns about a missing target and blocks "Back up now" for the plan', () => {
    const plan = { ...PLAN, effectiveTargetId: null, effectiveTargetName: null, state: 'waiting_target' as const };
    const { tab, find } = setup({ hasTarget: false, plans: [plan] });

    expect(find('backups-no-target')?.textContent).toContain('There is no backup target yet');
    expect(tab.rowMenu(plan).find((item) => item.id === 'run')?.disabled).toBe(true);
    expect(tab.rowMenu(PLAN).find((item) => item.id === 'run')?.disabled).toBe(false);
  });

  it('offers another attempt when the tools could not be installed', () => {
    const { tab, find } = setup({ toolsStatus: 'failed' });

    expect(find('backups-tools-failed')).not.toBeNull();
    tab.retrySetup();
    expect(service['retrySetup']).toHaveBeenCalledWith('sub-1', 'item-1', false);
    expect(tab.retrying()).toBe(false);
  });

  it('admins: targets of the customer of the service, no recovery kit', () => {
    const { tab, find } = setup({}, true);

    tab.openPlan(null);
    expect(service['targets']).toHaveBeenCalledWith(true, 'user-1');
    expect(tab.planOpen()).toBe(true);
    expect(find('backup-recovery-kit-open')).toBeNull();
  });

  it('runs and deletes plans', () => {
    const { tab } = setup();

    tab.onRowAction(PLAN, 'run');
    expect(service['runPlan']).toHaveBeenCalledWith('sub-1', 'item-1', 'plan-1', false);
    tab.onRowAction(PLAN, 'delete');
    expect(service['deletePlan']).not.toHaveBeenCalled();
    tab.confirmDelete();
    expect(service['deletePlan']).toHaveBeenCalledWith('sub-1', 'item-1', 'plan-1', false);
  });

  it('polls while the tools are installed or a plan runs', () => {
    jest.useFakeTimers();

    try {
      const { fixture } = setup({ toolsStatus: 'installing' });

      expect(service['overview']).toHaveBeenCalledTimes(1);
      jest.advanceTimersByTime(5000);
      expect(service['overview']).toHaveBeenCalledTimes(2);
      fixture.destroy();
      jest.advanceTimersByTime(20000);
      expect(service['overview']).toHaveBeenCalledTimes(2);
    } finally {
      jest.useRealTimers();
    }
  });
});
