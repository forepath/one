import type { Queue } from 'bullmq';

import type { JobActivity } from './job-activity.service';
import { defineJob } from './job-definition';
import { JobEnqueuer, jobIdOf } from './job-enqueuer.service';

class Runner {
  async run(): Promise<void> {
    return undefined;
  }
}

const fakeQueue = (name: string, states: Record<string, string> = {}) => {
  const remove = jest.fn(async () => undefined);

  return {
    name,
    add: jest.fn(async () => undefined),
    getJob: jest.fn(async (id: string) => (states[id] ? { getState: async () => states[id], remove } : undefined)),
    remove,
  };
};

describe('JobEnqueuer', () => {
  const definition = defineJob<{ invoiceId: string }>({
    name: 'dunning',
    queue: 'billing',
    id: ({ invoiceId }) => ['dunning:invoice', invoiceId],
    run: Runner,
    timeout: '1m',
    priority: 10,
    history: { completed: 'none' },
  });
  const setup = (states = {}, legacyStates = {}) => {
    const queue = fakeQueue('billing', states);
    const legacy = fakeQueue('old', legacyStates);

    return {
      queue,
      enqueuer: new JobEnqueuer([queue, fakeQueue('schedule')] as unknown as Queue[], [legacy] as unknown as Queue[]),
    };
  };

  it('adds the job to its queue with the options of its definition', async () => {
    const { queue, enqueuer } = setup();

    await enqueuer.enqueue(definition, { invoiceId: 'i1' }, { delayMs: 50 });

    expect(queue.add).toHaveBeenCalledWith(
      'dunning.unit',
      { invoiceId: 'i1' },
      {
        jobId: 'dunning.invoice.i1',
        attempts: 3,
        backoff: { type: 'exponential', delay: 5_000 },
        removeOnComplete: true,
        removeOnFail: false,
        priority: 10,
        delay: 50,
      },
    );
  });

  it.each(['waiting', 'delayed', 'active', 'prioritized'])('does not add a job that is %s', async (state) => {
    const { queue, enqueuer } = setup({ 'dunning.invoice.i1': state });

    await enqueuer.enqueue(definition, { invoiceId: 'i1' });
    expect(queue.add).not.toHaveBeenCalled();
  });

  it('replaces a finished job', async () => {
    const { queue, enqueuer } = setup({ 'dunning.invoice.i1': 'failed' });

    await enqueuer.enqueue(definition, { invoiceId: 'i1' });
    expect(queue.remove).toHaveBeenCalled();
    expect(queue.add).toHaveBeenCalledTimes(1);
  });

  it('does not add a job again that still waits in the old queue', async () => {
    const waiting = setup({}, { 'dunning.invoice.i1': 'delayed' });
    const finished = setup({}, { 'dunning.invoice.i1': 'completed' });

    await waiting.enqueuer.enqueue(definition, { invoiceId: 'i1' });
    await finished.enqueuer.enqueue(definition, { invoiceId: 'i1' });
    expect(waiting.queue.add).not.toHaveBeenCalled();
    expect(finished.queue.add).toHaveBeenCalledTimes(1);
  });

  it('starts a finder by hand', async () => {
    const { enqueuer } = setup();

    await enqueuer.start(definition, { requestId: 'r' }, ['request', 'r']);
    expect(enqueuer.queue('schedule').add).toHaveBeenCalledWith(
      'dunning.coordinator',
      { requestId: 'r' },
      expect.objectContaining({ jobId: 'request.r' }),
    );
  });

  it('runs a schedule now, under an id that stays the same', async () => {
    const changed = jest.fn();
    const schedule = fakeQueue('schedule', { 'run-now.cleanup': 'completed' });
    const enqueuer = new JobEnqueuer([schedule] as unknown as Queue[], [], { changed } as unknown as JobActivity);
    const cleanup = defineJob({
      name: 'cleanup',
      queue: 'schedule',
      run: Runner,
      timeout: '1m',
      schedule: { every: '1h' },
    });

    await expect(enqueuer.runScheduleNow(cleanup)).resolves.toBeDefined();
    expect(schedule.add).toHaveBeenCalledWith(
      'cleanup.unit',
      {},
      expect.objectContaining({ jobId: 'run-now.cleanup' }),
    );
    expect(changed).toHaveBeenCalledWith('schedule');
  });

  it('lists every queue once, those of the previous release at the end', () => {
    const queues = [fakeQueue('billing'), fakeQueue('emails')] as unknown as Queue[];
    const enqueuer = new JobEnqueuer(queues, [queues[0], fakeQueue('old')] as unknown as Queue[]);

    expect(enqueuer.all().map(({ name }) => name)).toEqual(['billing', 'emails', 'old']);
  });

  it('rejects an unknown queue', () => {
    expect(() => setup().enqueuer.queue('nope')).toThrow('Unknown queue "nope"');
  });

  it('builds ids from plain payloads only', () => {
    expect(jobIdOf<object>({ name: 'a' }, { tenantId: 't', id: 'x', offset: 0 })).toEqual(['a', 't', 'x', 0]);
    expect(() => jobIdOf<object>({ name: 'a' }, { document: {} })).toThrow('needs an id rule');
  });
});
