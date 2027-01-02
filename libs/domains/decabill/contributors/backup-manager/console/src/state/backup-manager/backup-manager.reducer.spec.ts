import { OVERVIEW, TARGET } from '../../testing/backup-manager.testing';
import type { BackupRequest } from '../../types/backup-requests.types';

import {
  change,
  changeFailure,
  changeSuccess,
  closeView,
  load,
  loadFailure,
  loadSuccess,
} from './backup-manager.actions';
import { backupManagerReducer, initialBackupManagerState } from './backup-manager.reducer';

describe('backupManagerReducer', () => {
  const overview: BackupRequest = { kind: 'overview', subscriptionId: 's', itemId: 'i', admin: false };
  const targets: BackupRequest = { kind: 'planTargets', admin: false };
  const loaded = backupManagerReducer(initialBackupManagerState, loadSuccess({ request: overview, value: OVERVIEW }));

  it('keeps value and error until the next answer', () => {
    const failed = backupManagerReducer(loaded, loadFailure({ request: overview, error: 'Down' }));

    expect(failed.values.overview).toEqual({ value: OVERVIEW, loading: false, error: 'Down' });
    expect(backupManagerReducer(failed, load({ request: overview })).values.overview).toEqual({
      value: OVERVIEW,
      loading: true,
      error: 'Down',
    });
  });

  it('forgets both when something else is loaded', () => {
    expect(backupManagerReducer(loaded, load({ request: overview, reset: true })).values.overview).toEqual({
      value: null,
      loading: true,
      error: null,
    });
  });

  it('knows which changes are under way', () => {
    const run = change({ change: { kind: 'runPlan', planId: 'p', subscriptionId: 's', itemId: 'i', admin: false } });
    const busy = [run, run, change({ change: { kind: 'setDefaultTarget', targetId: 't', admin: false } })].reduce(
      backupManagerReducer,
      loaded,
    );

    expect(busy.busy).toEqual(['runPlan', 'setDefaultTarget']);

    const done = backupManagerReducer(busy, changeSuccess({ kind: 'setDefaultTarget', result: TARGET }));
    const failure = { kind: 'runPlan', message: 'No', challenge: null } as const;

    expect(backupManagerReducer(done, changeFailure({ failure })).busy).toEqual([]);
  });

  it('forgets what belongs to a closed view only', () => {
    const state = backupManagerReducer(loaded, loadSuccess({ request: targets, value: [TARGET] }));

    expect(Object.keys(backupManagerReducer(state, closeView({ view: 'history' })).values)).toEqual([
      'overview',
      'planTargets',
    ]);
    expect(backupManagerReducer(state, closeView({ view: 'tab' }))).toEqual(initialBackupManagerState);
  });
});
