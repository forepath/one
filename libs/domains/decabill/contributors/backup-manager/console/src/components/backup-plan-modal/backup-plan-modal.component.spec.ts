import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';

import { OVERVIEW, PLAN, provideBackupManagerTesting, TARGET } from '../../testing/backup-manager.testing';
import type { BackupPlan, BackupServiceOverview } from '../../types/backup-manager.types';
import { planForm, planInput } from '../../utils/backup-plan-form.utils';

import { BackupPlanModalComponent } from './backup-plan-modal.component';

describe('BackupPlanModalComponent', () => {
  const options = { projects: [], volumes: [], applications: null };
  const backups = { getContentOptions: jest.fn(), savePlan: jest.fn() };

  function setup(plan: BackupPlan | null, overview: Partial<BackupServiceOverview> = {}) {
    TestBed.configureTestingModule({
      imports: [BackupPlanModalComponent],
      providers: provideBackupManagerTesting({ backups }),
    });

    const fixture = TestBed.createComponent(BackupPlanModalComponent);
    const saved = jest.fn();

    fixture.componentInstance.saved.subscribe(saved);
    fixture.componentRef.setInput('overview', { ...OVERVIEW, ...overview });
    fixture.componentRef.setInput('targets', [TARGET]);
    fixture.componentRef.setInput('plan', plan);
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();

    return { modal: fixture.componentInstance, saved };
  }

  beforeEach(() => {
    jest.resetAllMocks();
    backups.getContentOptions.mockReturnValue(of(options));
    backups.savePlan.mockReturnValue(of(PLAN));
  });

  it('creates a plan on the default target', () => {
    const { modal, saved } = setup(null);

    expect(modal.defaultTargetLabel()).toBe('Default target (Storage)');
    modal.form.name = 'Nightly';
    modal.save();
    expect(backups.savePlan).toHaveBeenCalledWith(
      'sub-1',
      'item-1',
      null,
      planInput({ ...planForm(null), name: 'Nightly' }),
      false,
    );
    expect(saved).toHaveBeenCalledTimes(1);
    expect(modal.open()).toBe(false);
  });

  it('stays open and says why a plan was refused', () => {
    const { modal, saved } = setup(PLAN);

    backups.savePlan.mockReturnValue(throwError(() => ({ error: { message: 'No' } })));
    modal.save();
    expect(backups.savePlan).toHaveBeenCalledWith('sub-1', 'item-1', 'plan-1', expect.anything(), false);
    expect([modal.open(), modal.error(), modal.busy()]).toEqual([true, 'No', false]);
    expect(saved).not.toHaveBeenCalled();
  });

  it('asks for projects, volumes and applications only if an add-on knows them', () => {
    setup(null);
    expect(backups.getContentOptions).not.toHaveBeenCalled();
    TestBed.resetTestingModule();
    expect(setup(null, { containerManager: true }).modal.options()).toEqual(options);
    expect(backups.getContentOptions).toHaveBeenCalledWith('sub-1', 'item-1', false);
  });

  it('goes on without them when the server cannot say', () => {
    backups.getContentOptions.mockReturnValue(throwError(() => null));

    expect(setup(null, { applicationStore: true }).modal.options()).toEqual({
      projects: null,
      volumes: null,
      applications: null,
    });
  });
});
