import type { Job } from 'bullmq';

import { createQueueProcessor } from './queue-processor';

describe('createQueueProcessor', () => {
  afterEach(() => {
    delete process.env.QUEUE_WORKER_CONCURRENCY_AGENT_RUNS;
  });

  it('serves the queue with its own number of parallel jobs', () => {
    process.env.QUEUE_WORKER_CONCURRENCY_AGENT_RUNS = '4';
    const processor = createQueueProcessor({ name: 'agent-runs', concurrency: 10, lockDurationMs: 600_000 });
    const metadata = Reflect.getMetadataKeys(processor).map((key) => Reflect.getMetadata(key, processor));

    expect(processor.name).toBe('QueueProcessor(agent-runs)');
    expect(metadata).toContainEqual(expect.objectContaining({ name: 'agent-runs' }));
    expect(metadata).toContainEqual({ concurrency: 4, lockDuration: 600_000 });
  });

  it('hands every job to the dispatcher', async () => {
    const process = jest.fn(async () => undefined);
    const worker = new (createQueueProcessor({ name: 'emails' }))({ process });
    const job = { name: 'email-deliver' } as Job;

    await worker.process(job, 'token');
    expect(process).toHaveBeenCalledWith(job, 'token');
  });

  it('tells the Queues page about the start and the end, also of a failed job', async () => {
    const activity = { changed: jest.fn() };
    const dispatcher = { process: jest.fn(async () => Promise.reject(new Error('no'))) };
    const worker = new (createQueueProcessor({ name: 'emails' }))(dispatcher, activity);

    await expect(worker.process({} as Job, 'token')).rejects.toThrow('no');
    expect(activity.changed.mock.calls).toEqual([['emails'], ['emails']]);
  });
});
