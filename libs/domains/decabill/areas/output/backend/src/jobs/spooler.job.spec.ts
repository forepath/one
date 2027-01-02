import { SpoolerJob, spoolerJob } from './spooler.job';

describe('SpoolerJob', () => {
  const spooler = { repair: jest.fn(), execute: jest.fn() };
  const job = new SpoolerJob(spooler as never);

  it('lets the spooler look for lost jobs and adds none itself', async () => {
    await expect(job.find()).resolves.toBeUndefined();
    expect(spooler.repair).toHaveBeenCalled();
  });

  it('runs one job and says which attempt it is', async () => {
    await job.run({ spoolJobId: 'job-1', tenantId: 'acme' }, { job: { attemptsMade: 1 }, maxAttempts: 3 } as never);

    expect(spooler.execute).toHaveBeenCalledWith('job-1', { attemptsMade: 1, maxAttempts: 3 });
  });

  // Jobs of older versions are still in the queue
  it('keeps the queue, the ids and the attempts of the background job', () => {
    expect(spoolerJob).toMatchObject({
      name: 'spooler',
      queue: 'output',
      schedule: { every: '60s', setting: 'SPOOLER_COORDINATOR_INTERVAL' },
      per: 'tenant',
      findOnce: true,
      attempts: 3,
      backoff: 10_000,
      timeout: 900_000,
      history: { completed: 'none', failed: 'none' },
      visible: ['spoolJobId'],
    });
    expect(spoolerJob.id?.({ spoolJobId: 'job-1', tenantId: 'acme' })).toEqual(['spooler', 'job-1']);
  });
});
