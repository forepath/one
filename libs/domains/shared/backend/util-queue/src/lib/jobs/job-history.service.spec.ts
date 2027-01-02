import type { Queue } from 'bullmq';

import { defineJob } from './job-definition';
import { JobHistoryService } from './job-history.service';
import { JobRegistry } from './job-registry';

class Runner {
  async run(): Promise<void> {
    return undefined;
  }
}

const HOUR = 3_600_000;
const NOW = 1_000 * HOUR;

interface FakeJob {
  id: string;
  name: string;
  finishedOn: number;
  repeatJobKey?: string;
  remove(): Promise<void>;
}

/** Lists oldest first, like BullMQ. */
const fakeQueue = (name: string, entries: Array<{ id: string; hours: number; name?: string; schedule?: string }>) => {
  let jobs: FakeJob[] = [...entries]
    .sort((a, b) => b.hours - a.hours)
    .map(({ id, hours, name: jobName = 'a.unit', schedule }) => ({
      id,
      name: jobName,
      finishedOn: NOW - hours * HOUR,
      repeatJobKey: schedule,
      remove: async () => {
        jobs = jobs.filter((job) => job.id !== id);
      },
    }));

  return {
    left: () => jobs.map(({ id }) => id),
    queue: {
      name,
      getJobs: async ([state]: string[], start: number, end: number) =>
        state === 'completed' ? jobs.slice(start, end + 1) : [],
    } as unknown as Queue,
  };
};
const registry = new JobRegistry(
  [{ name: 'q' }],
  [
    defineJob({ name: 'a', queue: 'q', run: Runner, timeout: '1m' }),
    defineJob({ name: 'mail', queue: 'q', run: Runner, timeout: '1m', history: { completed: '1h' } }),
  ],
);

describe('JobHistoryService', () => {
  it('removes finished jobs after 48 hours, or after their own time', async () => {
    const { queue, left } = fakeQueue('q', [
      { id: 'old', hours: 49 },
      { id: 'young', hours: 47 },
      { id: 'old-mail', hours: 2, name: 'mail.unit' },
      { id: 'young-mail', hours: 0.5, name: 'mail.unit' },
      { id: 'unknown', hours: 60, name: 'gone' },
    ]);

    expect(await new JobHistoryService(registry, [queue]).trim(NOW)).toBe(3);
    expect(left()).toEqual(['young', 'young-mail']);
  });

  it('keeps the last three runs of every schedule', async () => {
    const { queue, left } = fakeQueue('q', [
      ...[1, 2, 3, 4, 5].map((month) => ({ id: `m${month}`, hours: month * 720, schedule: 'monthly' })),
      { id: 'd1', hours: 100, schedule: 'daily' },
    ]);

    expect(await new JobHistoryService(registry, [queue]).trim(NOW)).toBe(2);
    expect(left()).toEqual(['m3', 'm2', 'm1', 'd1']);
  });

  it('works through long lists page by page', async () => {
    const { queue, left } = fakeQueue('q', [
      ...Array.from({ length: 1_700 }, (_unused, index) => ({ id: `o${index}`, hours: 50 + index, name: 'a.unit' })),
      ...Array.from({ length: 600 }, (_unused, index) => ({
        id: `s${index}`,
        hours: 2_000 + index,
        schedule: `s${index}`,
      })),
      { id: 'young', hours: 1 },
    ]);

    expect(await new JobHistoryService(registry, [queue]).trim(NOW)).toBe(1_700);
    expect(left()).toHaveLength(601);
  });

  it('stops when its time limit is over', async () => {
    const { queue } = fakeQueue('q', [{ id: 'old', hours: 49 }]);

    await expect(new JobHistoryService(registry, [queue]).trim(NOW, AbortSignal.abort())).rejects.toThrow();
  });
});
