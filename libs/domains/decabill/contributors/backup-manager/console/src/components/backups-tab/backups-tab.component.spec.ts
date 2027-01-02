import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';

import { createNotify, OVERVIEW, PLAN, provideBackupManagerTesting } from '../../testing/backup-manager.testing';
import type { BackupServiceOverview } from '../../types/backup-manager.types';

import { BackupsTabComponent } from './backups-tab.component';

describe('BackupsTabComponent', () => {
  let service: Record<string, jest.Mock>;
  let notify: ReturnType<typeof createNotify>;

  function setup(overview: Partial<BackupServiceOverview> = {}, adminMode = false) {
    service = {
      getOverview: jest.fn(() => of({ ...OVERVIEW, ...overview })),
      listTargets: jest.fn(() => of([])),
      runPlan: jest.fn(() => of({ id: 'run-1' })),
      deletePlan: jest.fn(() => of(undefined)),
      retrySetup: jest.fn(() => of(undefined)),
      listBackups: jest.fn(() => of({ items: [], total: 0 })),
      listRestores: jest.fn(() => of({ items: [], total: 0 })),
    };
    notify = createNotify();
    TestBed.configureTestingModule({
      imports: [BackupsTabComponent],
      providers: provideBackupManagerTesting({ backups: service, notify }),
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
    expect(service['listTargets']).toHaveBeenCalledWith(true, 'user-1');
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

      expect(service['getOverview']).toHaveBeenCalledTimes(1);
      jest.advanceTimersByTime(5000);
      expect(service['getOverview']).toHaveBeenCalledTimes(2);
      fixture.destroy();
      jest.advanceTimersByTime(20000);
      expect(service['getOverview']).toHaveBeenCalledTimes(2);
    } finally {
      jest.useRealTimers();
    }
  });

  it('opens the plan only with the targets it can use', () => {
    const { tab } = setup();

    service['listTargets'].mockReturnValueOnce(throwError(() => ({ error: { message: 'Down' } })));
    tab.onRowAction(PLAN, 'edit');
    expect(notify.error).toHaveBeenCalledWith('Down');
    expect(tab.planOpen()).toBe(false);
    tab.onRowAction(PLAN, 'edit');
    expect([tab.planOpen(), tab.selected()]).toEqual([true, PLAN]);
  });

  it('starts with the plans of another service', () => {
    const { fixture, tab } = setup();

    tab.setView('restores');
    service['getOverview'].mockReturnValueOnce(of({ ...OVERVIEW, subscriptionItemId: 'item-2', plans: [] }));
    fixture.componentRef.setInput('itemId', 'item-2');
    fixture.detectChanges();
    expect([tab.view(), tab.plans()]).toEqual(['plans', []]);
    expect(service['getOverview']).toHaveBeenLastCalledWith('sub-1', 'item-2', false);
  });

  it('opens the backups and restores of the service', () => {
    const { fixture, tab, find } = setup();

    tab.setView('backups');
    fixture.detectChanges();
    expect(service['listBackups']).toHaveBeenCalledWith(
      expect.objectContaining({ subscriptionItemId: 'item-1' }),
      false,
    );
    tab.setView('plans');
    fixture.detectChanges();
    expect(service['getOverview']).toHaveBeenCalledTimes(2);
    expect(find('backup-plans')).not.toBeNull();
  });
});
