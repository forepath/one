import { initialSpoolJobsState } from './spool-jobs.reducer';
import {
  selectSpoolJobs,
  selectSpoolJobsChangeError,
  selectSpoolJobsChanging,
  selectSpoolJobsError,
  selectSpoolJobsLoading,
  selectSpoolJobsPage,
  selectSpoolJobsTotal,
} from './spool-jobs.selectors';

describe('selectors of the jobs', () => {
  it('read the state', () => {
    const state = {
      ...initialSpoolJobsState,
      items: [{ id: 'j1' }] as never,
      total: 1,
      status: 'failed' as const,
      page: 2,
      loading: true,
      error: 'a',
      changing: true,
      changeError: 'b',
    };

    expect(selectSpoolJobs.projector(state)).toEqual([{ id: 'j1' }]);
    expect(selectSpoolJobsTotal.projector(state)).toBe(1);
    expect(selectSpoolJobsLoading.projector(state)).toBe(true);
    expect(selectSpoolJobsError.projector(state)).toBe('a');
    expect(selectSpoolJobsChanging.projector(state)).toBe(true);
    expect(selectSpoolJobsChangeError.projector(state)).toBe('b');
    expect(selectSpoolJobsPage.projector(state)).toEqual({ status: 'failed', page: 2, pageSize: 25 });
  });
});
