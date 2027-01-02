import {
  cancelSpoolJob,
  changeSpoolJobFailure,
  changeSpoolJobSuccess,
  loadSpoolJobs,
  loadSpoolJobsFailure,
  loadSpoolJobsSuccess,
  retrySpoolJob,
} from './spool-jobs.actions';
import { initialSpoolJobsState, spoolJobsReducer } from './spool-jobs.reducer';

describe('spoolJobsReducer', () => {
  it('remembers the page and shows that it loads', () => {
    const state = spoolJobsReducer(undefined, loadSpoolJobs({ status: 'failed', page: 2, pageSize: 50 }));

    expect(state).toMatchObject({ status: 'failed', page: 2, pageSize: 50, loading: true });
    expect(spoolJobsReducer(state, loadSpoolJobsSuccess({ items: [{ id: 'j1' }] as never, total: 51 }))).toMatchObject({
      items: [{ id: 'j1' }],
      total: 51,
      loading: false,
    });
  });

  it('keeps the list while live updates load and after a failure', () => {
    const state = { ...initialSpoolJobsState, items: [{ id: 'j1' }] as never };

    expect(spoolJobsReducer(state, loadSpoolJobs({ page: 1, pageSize: 25, isQuiet: true })).loading).toBe(false);
    expect(spoolJobsReducer(state, loadSpoolJobsFailure({ error: 'down' }))).toMatchObject({
      items: [{ id: 'j1' }],
      error: 'down',
    });
  });

  it('follows a change', () => {
    const state = spoolJobsReducer(undefined, retrySpoolJob({ id: 'j1' }));

    expect(state.changing).toBe(true);
    expect(spoolJobsReducer(state, changeSpoolJobSuccess())).toMatchObject({ changing: false, changeError: null });

    const failed = spoolJobsReducer(state, changeSpoolJobFailure({ error: 'too late' }));

    expect(failed).toMatchObject({ changing: false, changeError: 'too late' });
    expect(spoolJobsReducer(failed, cancelSpoolJob({ id: 'j1' })).changeError).toBeNull();
  });
});
