import type { ModuleRef } from '@nestjs/core';
import { DelayedError, UnrecoverableError, type Job } from 'bullmq';

import { defineJob, type JobContext } from './job-definition';
import { JobDispatcher, JobTimeoutError } from './job-dispatcher.service';
import type { JobEnqueuer } from './job-enqueuer.service';
import { JobLockService } from './job-lock.service';
import { JobRegistry } from './job-registry';
import { applicationJobScope, type JobScope } from './job-scope';
import type { ScheduleRunsStore } from './schedule-runs.store';

class Finder {
  find = jest.fn();
}
class Runner {
  run = jest.fn(async (..._args: unknown[]): Promise<void> => undefined);
}

const fakeJob = (name: string, data: unknown = {}, id = '1') =>
  ({
    name,
    data,
    id,
    attemptsMade: 1,
    opts: { attempts: 3 },
    moveToDelayed: jest.fn(async () => undefined),
  }) as unknown as Job & {
    moveToDelayed: jest.Mock;
  };
const tenantScope = (): JobScope & { within: jest.Mock; refreshSettings: jest.Mock } => ({
  requiredFields: ['tenantId'],
  each: async (visit) => {
    await visit({ tenantId: 't1' });
    await visit({ tenantId: 't2' });
  },
  within: jest.fn((_definition, _payload, work: () => Promise<void>) => work()),
  refreshSettings: jest.fn(async () => undefined),
});
const setup = (options: object, scope: JobScope = applicationJobScope) => {
  const scheduleRuns = { record: jest.fn(async () => undefined) };
  const finder = new Finder();
  const runner = new Runner();
  const definition = defineJob({ name: 'a', queue: 'q', run: Runner, timeout: '1m', ...options } as never);
  const enqueue = jest.fn(async () => undefined);
  const locks = new JobLockService();
  const dispatcher = new JobDispatcher(
    new JobRegistry([{ name: 'q' }, { name: 'schedule' }], [definition]),
    { enqueue } as unknown as JobEnqueuer,
    locks,
    { get: (type: unknown) => (type === Finder ? finder : runner) } as unknown as ModuleRef,
    scope,
    scheduleRuns as unknown as ScheduleRunsStore,
  );

  return { definition, dispatcher, enqueue, scheduleRuns, finder, runner, locks };
};

describe('JobDispatcher', () => {
  it('keeps the last run of a schedule with its result, but not of other jobs', async () => {
    const { dispatcher, runner, scheduleRuns } = setup({ schedule: { every: '1h' } });
    const scheduled = { ...fakeJob('a.unit'), repeatJobKey: 'coordinator.a' } as unknown as Job;
    const byHand = fakeJob('a.unit', {}, 'run-now.a');

    await dispatcher.process(fakeJob('a.unit'));
    expect(scheduleRuns.record).not.toHaveBeenCalled();

    await dispatcher.process(scheduled);
    runner.run.mockRejectedValueOnce(new Error('offline'));
    await expect(dispatcher.process(byHand)).rejects.toThrow('offline');
    runner.run.mockRejectedValueOnce(new DelayedError());
    await expect(dispatcher.process(byHand)).rejects.toThrow(DelayedError);

    expect(scheduleRuns.record.mock.calls).toEqual([
      ['coordinator.a', expect.objectContaining({ result: 'completed' })],
      ['coordinator.a', expect.objectContaining({ result: 'failed', error: 'offline' })],
    ]);
  });

  it('fails visibly and finally for an unknown job', async () => {
    await expect(setup({}).dispatcher.process(fakeJob('gone.unit'))).rejects.toThrow(UnrecoverableError);
  });

  it('runs a job with its payload and attempt', async () => {
    const { dispatcher, runner } = setup({});

    await dispatcher.process(fakeJob('a.unit', { id: 'x' }));
    expect(runner.run).toHaveBeenCalledWith({ id: 'x' }, expect.objectContaining({ attempt: 2, maxAttempts: 3 }));
  });

  it('enqueues what the finder returns or yields', async () => {
    const { definition, dispatcher, enqueue, finder } = setup({ find: Finder });

    finder.find.mockResolvedValueOnce([{ id: 'x' }, { id: 'y' }]);
    await dispatcher.process(fakeJob('a.coordinator'));
    finder.find.mockImplementationOnce(async function* () {
      yield { id: 'z' };
    });
    await dispatcher.process(fakeJob('a.coordinator'));
    finder.find.mockResolvedValueOnce(undefined);
    await dispatcher.process(fakeJob('a.coordinator'));

    expect(enqueue.mock.calls).toEqual([
      [definition, { id: 'x' }],
      [definition, { id: 'y' }],
      [definition, { id: 'z' }],
    ]);
  });

  it('finds work per tenant and continues after a tenant with a problem', async () => {
    const { dispatcher, enqueue, finder } = setup({ find: Finder, per: 'tenant' }, tenantScope());

    finder.find.mockRejectedValueOnce(new Error('broken')).mockResolvedValueOnce([{ id: 'x' }]);
    await expect(dispatcher.process(fakeJob('a.coordinator'))).rejects.toThrow('broken');
    expect(enqueue).toHaveBeenCalledTimes(1);
    expect(enqueue).toHaveBeenCalledWith(expect.anything(), { id: 'x', tenantId: 't2' });
  });

  it('starts one job per tenant without a finder', async () => {
    const { dispatcher, enqueue } = setup({ per: 'tenant', schedule: { every: '1m' } }, tenantScope());

    await dispatcher.process(fakeJob('a.coordinator'));
    expect(enqueue.mock.calls.map(([, payload]: unknown[]) => payload)).toEqual([
      { tenantId: 't1' },
      { tenantId: 't2' },
    ]);
  });

  it('lets a finder look at all tenants at once', async () => {
    const { dispatcher, enqueue, finder } = setup({ find: Finder, findOnce: true, per: 'tenant' }, tenantScope());

    finder.find.mockResolvedValueOnce([{ id: 'x', tenantId: 't5' }]);
    await dispatcher.process(fakeJob('a.coordinator'));
    expect(enqueue).toHaveBeenCalledWith(expect.anything(), { id: 'x', tenantId: 't5' });

    finder.find.mockResolvedValueOnce([{ id: 'x' }]);
    await expect(dispatcher.process(fakeJob('a.coordinator'))).rejects.toThrow('without tenantId');
  });

  it('stays in the tenant a finder was started for', async () => {
    const scope = tenantScope();
    const { dispatcher, enqueue, finder } = setup({ find: Finder, per: 'tenant' }, scope);

    finder.find.mockResolvedValueOnce([{ id: 'x' }]);
    await dispatcher.process(fakeJob('a.coordinator', { tenantId: 't9', reason: 'r' }));
    expect(scope.within).toHaveBeenCalledTimes(1);
    expect(finder.find).toHaveBeenCalledWith({ tenantId: 't9', reason: 'r' }, expect.anything());
    expect(enqueue).toHaveBeenCalledWith(expect.anything(), { id: 'x', tenantId: 't9' });
  });

  it('runs a tenant job inside its tenant, with fresh settings if wanted', async () => {
    const scope = tenantScope();
    const { dispatcher } = setup({ per: 'tenant', freshSettings: true }, scope);

    await dispatcher.process(fakeJob('a.unit', { tenantId: 't1' }));
    expect(scope.refreshSettings).toHaveBeenCalledTimes(1);
    expect(scope.within).toHaveBeenCalledWith(expect.anything(), { tenantId: 't1' }, expect.any(Function), '1');
  });

  it('puts a job back while another one changes the same thing', async () => {
    const { dispatcher, runner, locks } = setup({ lock: ({ id }: { id: string }) => `thing:${id}` });
    const job = fakeJob('a.unit', { id: 'x' });
    const release = await locks.acquire(['thing:x']);

    await expect(dispatcher.process(job, 'token')).rejects.toThrow(DelayedError);
    expect(job.moveToDelayed).toHaveBeenCalledWith(expect.any(Number), 'token');
    expect(runner.run).not.toHaveBeenCalled();

    await release?.();
    await dispatcher.process(job);
    expect(runner.run).toHaveBeenCalledTimes(1);
  });

  it('lets a job put itself back', async () => {
    const { dispatcher, runner } = setup({});
    const job = fakeJob('a.unit');

    runner.run.mockImplementationOnce((_payload, context) => (context as JobContext).postpone(10));
    await expect(dispatcher.process(job, 'token')).rejects.toThrow(DelayedError);
  });

  it('ends a job at its time limit and keeps the next attempt away until the work is over', async () => {
    const { dispatcher, runner } = setup({ timeout: 10 });
    let finish: () => void = () => undefined;
    let signal: AbortSignal | undefined;

    runner.run.mockImplementationOnce((_payload, context) => {
      signal = (context as JobContext).signal;

      return new Promise<void>((resolve) => (finish = resolve));
    });

    await expect(dispatcher.process(fakeJob('a.unit'))).rejects.toThrow(JobTimeoutError);
    expect(signal?.aborted).toBe(true);
    await expect(dispatcher.process(fakeJob('a.unit'))).rejects.toThrow(DelayedError);

    finish();
    await new Promise((resolve) => setImmediate(resolve));
    await dispatcher.process(fakeJob('a.unit'));
    expect(runner.run).toHaveBeenCalledTimes(2);
  });

  it('passes on the error of a failed job and releases its lock', async () => {
    const { dispatcher, runner } = setup({});

    runner.run.mockRejectedValueOnce(new Error('failed'));
    await expect(dispatcher.process(fakeJob('a.unit'))).rejects.toThrow('failed');
    await expect(dispatcher.process(fakeJob('a.unit'))).resolves.toBeUndefined();
  });
});
