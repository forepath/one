import { OVERVIEW, RUN } from '../../testing/update-manager.testing';

import {
  enterUpdateManager,
  loadHistoryFailure,
  loadOverviewFailure,
  loadOverviewSuccess,
  loadRunDetailFailure,
  loadRunDetailSuccess,
  loadRunsSuccess,
  pollRunSuccess,
  rebootScheduled,
  select,
  startTask,
  taskFailure,
  taskStarted,
} from './update-manager.actions';
import { initialUpdateManagerState, updateManagerReducer } from './update-manager.reducer';

describe('updateManagerReducer', () => {
  const entered = updateManagerReducer(
    initialUpdateManagerState,
    enterUpdateManager({ subscriptionId: 'sub-1', itemId: 'item-1', adminMode: true }),
  );

  it('resets on enter and stores the overview', () => {
    expect(entered).toEqual(expect.objectContaining({ subscriptionId: 'sub-1', itemId: 'item-1', adminMode: true }));

    const loaded = updateManagerReducer(entered, loadOverviewSuccess({ overview: OVERVIEW }));

    expect(loaded.overview).toBe(OVERVIEW);
    expect(updateManagerReducer(loaded, loadOverviewFailure({ error: 'down' })).error).toBe('down');
  });

  it('selects a started task and marks it active', () => {
    const started = updateManagerReducer(
      updateManagerReducer(
        updateManagerReducer(entered, loadOverviewSuccess({ overview: OVERVIEW })),
        startTask({ key: 'upgrade:apt:all', request: { kind: 'upgrade', manager: 'apt', scope: 'all' } }),
      ),
      taskStarted({ run: RUN }),
    );

    expect(started.pendingAction).toBeNull();
    expect(started.selected).toEqual({ type: 'run', id: 'run-1' });
    expect(started.runDetail).toEqual({ ...RUN, logTail: '' });
    expect(started.runs).toEqual([RUN]);
    expect(started.overview?.activeRun).toEqual(RUN);

    const finished = updateManagerReducer(
      started,
      pollRunSuccess({ run: { ...RUN, status: 'completed', exitCode: 0, logTail: 'ok' } }),
    );

    expect(finished.runDetail?.logTail).toBe('ok');
    expect(finished.runs[0]).toEqual(expect.objectContaining({ status: 'completed' }));
    expect(finished.runs[0]).not.toHaveProperty('logTail');
    expect(finished.overview?.activeRun).toBeNull();
  });

  it('keeps the detail of the selected run only', () => {
    const withRuns = updateManagerReducer(entered, loadRunsSuccess({ runs: [RUN] }));
    const other = updateManagerReducer(
      updateManagerReducer(withRuns, select({ selection: { type: 'manager', id: 'apt' } })),
      loadRunDetailSuccess({ run: { ...RUN, logTail: 'x' } }),
    );

    expect(other.runDetail).toBeNull();

    const opened = updateManagerReducer(
      updateManagerReducer(withRuns, select({ selection: { type: 'run', id: 'run-1' } })),
      loadRunDetailSuccess({ run: { ...RUN, logTail: 'x' } }),
    );

    expect(opened.runDetail?.logTail).toBe('x');
  });

  it('records failures, reboots and history errors', () => {
    expect(updateManagerReducer(entered, taskFailure({ error: 'busy' })).actionError).toBe('busy');
    expect(updateManagerReducer(entered, loadRunDetailFailure({ error: 'gone' }))).toEqual(
      expect.objectContaining({ runDetailError: 'gone', actionError: null }),
    );
    expect(updateManagerReducer(entered, rebootScheduled({ scheduledAt: 't' })).rebootScheduledAt).toBe('t');
    expect(updateManagerReducer(entered, loadHistoryFailure({ error: 'no' }))).toEqual(
      expect.objectContaining({ history: [], historyError: 'no' }),
    );
  });
});
