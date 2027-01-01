import type { JobEnqueuer, ScheduleRunsStore } from '@forepath/shared/backend/util-queue';
import { ConflictException, NotFoundException } from '@nestjs/common';

import { cleanupJob, createTestJob, createTestQueue, testRegistry } from '../testing/queues.testing';

import { QueueSchedulesService } from './queue-schedules.service';

describe('QueueSchedulesService', () => {
  const queue = createTestQueue('schedule');
  const job = createTestJob({ id: 'run-now.cleanup' });
  const enqueuer = { queue: () => queue, runScheduleNow: jest.fn(async () => job) };
  const runs = { read: jest.fn(async () => new Map()) };
  const service = new QueueSchedulesService(
    enqueuer as unknown as JobEnqueuer,
    testRegistry(),
    runs as unknown as ScheduleRunsStore,
  );
  const register = (isRegistered: boolean) =>
    (queue.getJobSchedulers as jest.Mock).mockResolvedValue(
      isRegistered
        ? [
            {
              key: cleanupJob.scheduleId,
              name: 'cleanup.unit',
              every: '3600000',
              next: Date.parse('2027-01-01T11:00:00Z'),
            },
          ]
        : [],
    );

  beforeEach(() => jest.clearAllMocks());

  it('shows the interval, the last run with its result and the next one', async () => {
    register(true);
    runs.read.mockResolvedValue(
      new Map([
        [
          cleanupJob.scheduleId,
          { startedAt: 'a', finishedAt: 'b', result: 'failed', error: 'no mail for jane@example.com' },
        ],
      ]),
    );

    await expect(service.list()).resolves.toEqual([
      {
        name: 'cleanup',
        queue: 'schedule',
        isEnabled: true,
        everyMs: 3_600_000,
        pattern: null,
        timezone: null,
        lastRun: { startedAt: 'a', finishedAt: 'b', result: 'failed', error: 'no mail for [EMAIL_REDACTED]' },
        nextRunAt: '2027-01-01T11:00:00.000Z',
      },
    ]);
  });

  it('starts a schedule now and notes who did it', async () => {
    register(true);

    await expect(service.runNow('cleanup', 'Jane')).resolves.toEqual({
      kind: 'run-schedule',
      queue: 'schedule',
      jobName: 'cleanup',
      jobId: 'run-now.cleanup',
    });
    expect(enqueuer.runScheduleNow).toHaveBeenCalledWith(cleanupJob);
    expect(job.log).toHaveBeenCalledWith(expect.stringMatching(/^Started by Jane at /));
  });

  it('does not start what is switched off or unknown', async () => {
    register(false);

    await expect(service.list()).resolves.toEqual([expect.objectContaining({ isEnabled: false, nextRunAt: null })]);
    await expect(service.runNow('cleanup', 'Jane')).rejects.toThrow(ConflictException);
    await expect(service.runNow('dunning', 'Jane')).rejects.toThrow(NotFoundException);
    expect(enqueuer.runScheduleNow).not.toHaveBeenCalled();
  });
});
