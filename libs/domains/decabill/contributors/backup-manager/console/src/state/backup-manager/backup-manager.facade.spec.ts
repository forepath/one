import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';

import { PLAN, provideBackupManagerTesting, TARGET } from '../../testing/backup-manager.testing';

import { BackupManagerFacade } from './backup-manager.facade';

describe('BackupManagerFacade', () => {
  const backups = { listTargets: jest.fn(), runPlan: jest.fn(), deletePlan: jest.fn() };
  const ref = { subscriptionId: 's', itemId: 'i', planId: PLAN.id, admin: false };
  let facade: BackupManagerFacade;

  beforeEach(() => {
    jest.resetAllMocks();
    TestBed.configureTestingModule({ providers: provideBackupManagerTesting({ backups }) });
    facade = TestBed.inject(BackupManagerFacade);
  });

  it('tells when a value arrives or not, and forgets it with its view', () => {
    const values: unknown[] = [];
    const seen: unknown[] = [];

    backups.listTargets.mockReturnValueOnce(of([TARGET])).mockReturnValueOnce(throwError(() => null));
    facade.value$('targets').subscribe((value) => values.push(value));
    facade.loaded$('targets').subscribe((value) => seen.push(value));
    facade.loadFailed$('targets').subscribe((message) => seen.push(message));
    facade.loaded$('planTargets').subscribe(() => seen.push('others'));
    facade.load({ kind: 'targets', admin: false });
    facade.load({ kind: 'targets', admin: false });
    facade.closeView('tab');
    facade.closeView('targets');

    expect(seen).toEqual([[TARGET], 'The request failed. Please try again.']);
    expect(values).toEqual([null, [TARGET], null]);
  });

  it('tells each change only to those who wait for its kind', () => {
    const seen: unknown[] = [];

    backups.runPlan.mockReturnValue(of({ id: 'run-1' }));
    backups.deletePlan.mockReturnValue(throwError(() => ({ error: { code: 'plan_not_found', message: 'Gone' } })));
    facade.changed$('runPlan').subscribe((result) => seen.push(result));
    facade.changed$('deletePlan').subscribe(() => seen.push('deleted'));
    facade.refused$('runPlan', 'deletePlan').subscribe(({ kind, message }) => seen.push(`${kind}: ${message}`));
    facade.refused$('savePlan').subscribe(() => seen.push('others'));
    facade.change({ kind: 'runPlan', ...ref });
    facade.change({ kind: 'deletePlan', ...ref });

    expect(seen).toEqual([{ id: 'run-1' }, 'deletePlan: Gone']);
  });
});
