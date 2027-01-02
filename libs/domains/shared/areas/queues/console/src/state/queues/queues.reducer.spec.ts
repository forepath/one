import { createTestJob, createTestJobDetails, createTestOverview } from '../../testing/queues.testing';

import { QueuesActions } from './queues.actions';
import { INITIAL_QUEUES_STATE, queuesReducer } from './queues.reducer';

describe('queuesReducer', () => {
  const query = { queue: 'billing', state: null, name: '', limit: 50, offset: 0 };
  const jobs = { items: [createTestJob()], total: 1, isIncomplete: false };
  const loaded = { ...INITIAL_QUEUES_STATE, query, jobs };

  it('keeps the rows while the same queue loads again, but not those of another one', () => {
    expect(queuesReducer(loaded, QueuesActions.loadJobs({ query: { ...query, offset: 50 } }))).toMatchObject({
      jobs,
      isLoadingJobs: true,
    });
    expect(queuesReducer(loaded, QueuesActions.loadJobs({ query: { ...query, queue: 'emails' } })).jobs).toBeNull();
  });

  it('keeps what is shown when loading fails, and forgets the error with the next success', () => {
    const failed = queuesReducer({ ...loaded, isLoadingJobs: true }, QueuesActions.loadFailure({ error: 'offline' }));

    expect(failed).toMatchObject({ jobs, error: 'offline', isLoadingJobs: false });
    expect(
      queuesReducer(failed, QueuesActions.loadOverviewSuccess({ overview: createTestOverview() })).error,
    ).toBeNull();
    expect(queuesReducer(failed, QueuesActions.loadSchedulesSuccess({ schedules: [] })).error).toBeNull();
    expect(queuesReducer(failed, QueuesActions.loadJobsSuccess({ jobs })).error).toBeNull();
  });

  it('closes the details after a retry, but not when it was refused', () => {
    const open = queuesReducer(loaded, QueuesActions.loadJobSuccess({ job: createTestJobDetails() }));
    const starting = queuesReducer(open, QueuesActions.retryJob({ queue: 'billing', id: 'dunning.1' }));

    expect(starting.isStarting).toBe(true);
    expect(queuesReducer(starting, QueuesActions.retryJobSuccess())).toMatchObject({ isStarting: false, job: null });
    expect(queuesReducer(starting, QueuesActions.startFailure({ error: 'no' }))).toMatchObject({
      isStarting: false,
      job: open.job,
      error: null,
    });
    expect(queuesReducer(open, QueuesActions.closeJob()).job).toBeNull();
  });
});
