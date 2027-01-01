import { Store } from '@ngrx/store';
import { firstValueFrom, of, throwError } from 'rxjs';

import type { QueuesService } from '../../services/queues.service';
import { createTestJobDetails, createTestOverview, createTestSchedule } from '../../testing/queues.testing';

import { QueuesActions } from './queues.actions';
import { queuesEffects } from './queues.effects';

describe('effects of the queues', () => {
  const query = { queue: 'billing', state: null, name: '', limit: 50, offset: 0 };
  const jobs = { items: [], total: 0, isIncomplete: false };
  const service = (answers: Partial<QueuesService>) => answers as QueuesService;
  const offline = () => throwError(() => new Error('offline'));
  const failure = QueuesActions.loadFailure({ error: 'offline' });
  const refused = QueuesActions.startFailure({ error: 'offline' });

  it('loads the overview', async () => {
    const overview = createTestOverview();
    const action = of(QueuesActions.loadOverview());

    await expect(
      firstValueFrom(queuesEffects.loadOverview(action, service({ getOverview: () => of(overview) }))),
    ).resolves.toEqual(QueuesActions.loadOverviewSuccess({ overview }));
    await expect(
      firstValueFrom(queuesEffects.loadOverview(action, service({ getOverview: offline }))),
    ).resolves.toEqual(failure);
  });

  it('loads the schedules, also after one was started', async () => {
    const schedules = [createTestSchedule()];

    for (const action of [QueuesActions.loadSchedules(), QueuesActions.runScheduleSuccess()]) {
      await expect(
        firstValueFrom(queuesEffects.loadSchedules(of(action), service({ listSchedules: () => of(schedules) }))),
      ).resolves.toEqual(QueuesActions.loadSchedulesSuccess({ schedules }));
    }
  });

  it('loads the jobs, and again with the same filters after a retry', async () => {
    await expect(
      firstValueFrom(
        queuesEffects.loadJobs(of(QueuesActions.loadJobs({ query })), service({ listJobs: () => of(jobs) })),
      ),
    ).resolves.toEqual(QueuesActions.loadJobsSuccess({ jobs }));
    await expect(
      firstValueFrom(
        queuesEffects.reloadJobs(of(QueuesActions.retryJobSuccess()), { select: () => of(query) } as unknown as Store),
      ),
    ).resolves.toEqual(QueuesActions.loadJobs({ query }));
  });

  it('opens a job, or reports that it is gone', async () => {
    const job = createTestJobDetails();
    const action = of(QueuesActions.loadJob({ queue: 'billing', id: job.id }));

    await expect(firstValueFrom(queuesEffects.loadJob(action, service({ getJob: () => of(job) })))).resolves.toEqual(
      QueuesActions.loadJobSuccess({ job }),
    );
    await expect(firstValueFrom(queuesEffects.loadJob(action, service({ getJob: offline })))).resolves.toEqual(refused);
  });

  it('retries a job and runs a schedule', async () => {
    const retry = of(QueuesActions.retryJob({ queue: 'billing', id: 'dunning.1' }));
    const run = of(QueuesActions.runSchedule({ name: 'dunning' }));

    await expect(
      firstValueFrom(queuesEffects.retryJob(retry, service({ retryJob: () => of(undefined) }))),
    ).resolves.toEqual(QueuesActions.retryJobSuccess());
    await expect(firstValueFrom(queuesEffects.retryJob(retry, service({ retryJob: offline })))).resolves.toEqual(
      refused,
    );
    await expect(
      firstValueFrom(queuesEffects.runSchedule(run, service({ runSchedule: () => of(undefined) }))),
    ).resolves.toEqual(QueuesActions.runScheduleSuccess());
    await expect(firstValueFrom(queuesEffects.runSchedule(run, service({ runSchedule: offline })))).resolves.toEqual(
      refused,
    );
  });

  it('tells the administrator what happened', () => {
    const notify = { success: jest.fn(), error: jest.fn() };
    const actions = of(QueuesActions.retryJobSuccess(), QueuesActions.runScheduleSuccess(), refused) as never;

    queuesEffects.reportRetry(actions, notify as never).subscribe();
    queuesEffects.reportStart(actions, notify as never).subscribe();
    queuesEffects.reportFailure(actions, notify as never).subscribe();

    expect(notify.success.mock.calls).toEqual([['The job runs again.'], ['The schedule has been started.']]);
    expect(notify.error).toHaveBeenCalledWith('offline');
  });
});
