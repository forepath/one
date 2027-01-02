import type { JobActivity, JobEnqueuer } from '@forepath/shared/backend/util-queue';
import { ConflictException, NotFoundException } from '@nestjs/common';
import type { Job } from 'bullmq';

import { createTestJob, createTestQueue, testRegistry } from '../testing/queues.testing';

import { QueueJobsService } from './queue-jobs.service';

describe('QueueJobsService', () => {
  const changed = jest.fn();
  const setup = (jobs: Record<string, Job[]>) => {
    const queue = createTestQueue('billing', jobs);
    const enqueuer = { all: () => [queue] } as unknown as JobEnqueuer;

    return {
      queue,
      service: new QueueJobsService(enqueuer, testRegistry(), { changed } as unknown as JobActivity),
    };
  };
  const jobs = (prefix: string, count: number, name = 'dunning.unit') =>
    Array.from({ length: count }, (_, index) => createTestJob({ id: `${prefix}${index}`, name }));
  const page = { limit: 3, offset: 0 };

  beforeEach(() => changed.mockClear());

  it('reads one page across all states', async () => {
    const { service } = setup({ active: jobs('a', 1), wait: jobs('w', 3), failed: jobs('f', 4) });
    const ids = async (offset: number) =>
      (await service.list('billing', { ...page, offset })).items.map(({ id, state }) => `${id} ${state}`);

    await expect(ids(0)).resolves.toEqual(['a0 active', 'w0 waiting', 'w1 waiting']);
    await expect(ids(3)).resolves.toEqual(['w2 waiting', 'f0 failed', 'f1 failed']);
    await expect(ids(6)).resolves.toEqual(['f2 failed', 'f3 failed']);
    await expect(service.list('billing', page)).resolves.toMatchObject({ total: 8, isIncomplete: false });
  });

  it('filters by state and name', async () => {
    const { service } = setup({ failed: [...jobs('f', 2), ...jobs('o', 2, 'other.unit')], wait: jobs('w', 1) });

    await expect(service.list('billing', { ...page, state: 'failed' })).resolves.toMatchObject({ total: 4 });
    await expect(service.list('billing', { ...page, state: 'failed', name: 'DUN' })).resolves.toMatchObject({
      total: 2,
      items: [{ id: 'f0' }, { id: 'f1' }],
    });
  });

  it('says so when a search by name did not look at everything', async () => {
    const { service } = setup({ completed: jobs('c', 2_001) });

    await expect(service.list('billing', { ...page, name: 'dunning' })).resolves.toMatchObject({
      total: 2_000,
      isIncomplete: true,
    });
  });

  it('retries a failed job and notes who did it', async () => {
    const job = createTestJob();
    const { service } = setup({ failed: [job] });

    await expect(service.retry('billing', 'dunning.1', 'Jane')).resolves.toEqual({
      kind: 'retry',
      queue: 'billing',
      jobName: 'dunning',
      jobId: 'dunning.1',
    });
    expect(job.log).toHaveBeenCalledWith(expect.stringMatching(/^Retried by Jane at /));
    expect(job.retry).toHaveBeenCalledWith('failed');
    expect(changed).toHaveBeenCalledWith('billing');
  });

  it('does not retry anything else', async () => {
    const waiting = createTestJob({ id: 'w' });
    const { service } = setup({ wait: [waiting], failed: [createTestJob({ id: 'x', name: 'gone.unit' })] });

    await expect(service.retry('billing', 'w', 'Jane')).rejects.toThrow(ConflictException);
    await expect(service.retry('billing', 'x', 'Jane')).rejects.toThrow(ConflictException);
    await expect(service.retry('billing', 'missing', 'Jane')).rejects.toThrow(NotFoundException);
    await expect(service.list('nope', page)).rejects.toThrow(NotFoundException);
    expect(waiting.retry).not.toHaveBeenCalled();
  });

  it('shows one job with its notes', async () => {
    const { queue, service } = setup({ failed: [createTestJob({ failedReason: 'offline' })] });

    (queue.getJobLogs as jest.Mock).mockResolvedValue({
      logs: ['Retried by Jane at 2027-01-01T10:00:00.000Z'],
      count: 1,
    });
    await expect(service.get('billing', 'dunning.1')).resolves.toMatchObject({
      error: 'offline',
      notes: ['Retried by Jane at 2027-01-01T10:00:00.000Z'],
    });
  });
});
