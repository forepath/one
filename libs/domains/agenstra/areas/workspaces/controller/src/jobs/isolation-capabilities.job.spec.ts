import { IsolationCapabilitiesJob, isolationCapabilitiesJob } from './isolation-capabilities.job';

describe('IsolationCapabilitiesJob', () => {
  const summaries = { listIdsDue: jest.fn(async () => ['w1', 'w2']), refresh: jest.fn() };
  const job = new IsolationCapabilitiesJob(summaries as never, { isolationBatchSize: 2 } as never);

  it('asks the workspaces whose turn it is, as many as the setting allows', async () => {
    await expect(job.find()).resolves.toEqual([{ clientId: 'w1' }, { clientId: 'w2' }]);
    expect(summaries.listIdsDue).toHaveBeenCalledWith(2);
  });

  it('asks one of them', async () => {
    await job.run({ clientId: 'w1' });

    expect(summaries.refresh).toHaveBeenCalledWith('w1');
  });

  it('keeps its name, queue and schedule, which waiting work and settings refer to', () => {
    expect(isolationCapabilitiesJob).toMatchObject({
      name: 'isolation-capabilities',
      queue: 'workspaces',
      schedule: { every: '15m', setting: 'ISOLATION_CAPABILITIES_INTERVAL_MS', zeroDisables: true },
    });
    expect(isolationCapabilitiesJob.id?.({ clientId: 'w1' })).toEqual(['isolation-capabilities:client', 'w1']);
  });
});
