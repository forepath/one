import { defineJob, type JobRunner } from './job-definition';

class Runner implements JobRunner<object> {
  async run(): Promise<void> {
    return undefined;
  }
}

class Finder {
  async find(): Promise<object[]> {
    return [];
  }
}

describe('defineJob', () => {
  it('fills in names, attempts and history', () => {
    const job = defineJob({
      name: 'stored-files.backfill',
      queue: 'maintenance',
      find: Finder,
      run: Runner,
      timeout: '5m',
    });

    expect(job).toMatchObject({
      unitName: 'stored-files.backfill.unit',
      coordinatorName: 'stored-files.backfill.coordinator',
      coordinatorQueue: 'schedule',
      per: 'application',
      attempts: 3,
      backoffMs: 5_000,
      findTimeoutMs: 600_000,
      completedAgeMs: 48 * 3_600_000,
      failedAgeMs: 14 * 86_400_000,
      scheduleId: 'coordinator.stored-files.backfill',
      handsOut: true,
    });
  });

  it('keeps given names and an own history', () => {
    const job = defineJob({
      name: 'email-deliver',
      queue: 'emails',
      unitName: 'email-deliver',
      run: Runner,
      timeout: '2m',
      history: { completed: 'none', failed: '1d' },
      schedule: { every: '1m', id: 'mails' },
    });

    expect(job.unitName).toBe('email-deliver');
    expect(job.completedAgeMs).toBeUndefined();
    expect(job.failedAgeMs).toBe(86_400_000);
    expect(job.scheduleId).toBe('coordinator.mails');
    expect(job.handsOut).toBe(false);
  });

  it('hands out one job per tenant on schedule even without a finder', () => {
    const perTenant = { name: 'a', queue: 'q', per: 'tenant', run: Runner, timeout: 1 } as const;

    expect(defineJob({ ...perTenant, schedule: { every: '1m' } }).handsOut).toBe(true);
    expect(defineJob(perTenant).handsOut).toBe(false);
  });

  it('rejects wrong names and a missing time limit', () => {
    expect(() => defineJob({ name: 'Wrong Name', queue: 'q', run: Runner, timeout: '1m' })).toThrow('Invalid job name');
    expect(() => defineJob({ name: 'a', queue: 'q', run: Runner, timeout: 0 })).toThrow('needs a time limit');
  });

  it('takes a fixed time limit or one that follows a setting', () => {
    let limit = 1_000;
    const fixed = defineJob({ name: 'a', queue: 'q', run: class {} as never, timeout: '5m' });
    const own = defineJob({ name: 'b', queue: 'q', run: class {} as never, timeout: () => limit });

    expect(fixed.timeoutMs()).toBe(300_000);
    limit = 2_000;
    expect(own.timeoutMs()).toBe(2_000);
  });
});
