import { defineJob, JobRegistry } from '@forepath/shared/backend/util-queue';
import type { Job, Queue } from 'bullmq';

class Runner {
  async run(): Promise<void> {
    return undefined;
  }
}

export const dunningJob = defineJob<{ invoiceId: string; email: string }>({
  name: 'dunning',
  queue: 'billing',
  id: ({ invoiceId }) => ['dunning', invoiceId],
  run: Runner,
  timeout: '1m',
  visible: ['invoiceId'],
});
export const cleanupJob = defineJob({
  name: 'cleanup',
  queue: 'schedule',
  run: Runner,
  timeout: '1m',
  schedule: { every: '1h' },
});

export const testRegistry = (): JobRegistry =>
  new JobRegistry([{ name: 'billing' }, { name: 'schedule' }], [dunningJob, cleanupJob]);

export function createTestJob(change: Partial<Job> = {}): Job & { log: jest.Mock; retry: jest.Mock } {
  return {
    id: 'dunning.1',
    name: 'dunning.unit',
    queueName: 'billing',
    data: { invoiceId: 'i1', email: 'jane@example.com' },
    attemptsMade: 3,
    opts: { attempts: 3 },
    timestamp: Date.parse('2027-01-01T10:00:00.000Z'),
    log: jest.fn(async () => 1),
    retry: jest.fn(async () => undefined),
    ...change,
  } as unknown as Job & { log: jest.Mock; retry: jest.Mock };
}

/** A queue with its jobs per BullMQ state, newest first. */
export function createTestQueue(name: string, jobs: Record<string, Job[]> = {}): Queue & { getJobs: jest.Mock } {
  const stateOf = (id: string): string | undefined =>
    Object.keys(jobs).find((state) => jobs[state].some((job) => job.id === id));

  return {
    name,
    getJobCounts: jest.fn(async () =>
      Object.fromEntries(Object.entries(jobs).map(([state, ofState]) => [state, ofState.length])),
    ),
    getJobs: jest.fn(async (states: string[], start: number, end: number, isAscending: boolean) =>
      states.flatMap((state) => {
        const ofState = jobs[state] ?? [];

        return (isAscending ? [...ofState].reverse() : ofState).slice(start, end + 1);
      }),
    ),
    getJob: jest.fn(async (id: string) => {
      const job = Object.values(jobs)
        .flat()
        .find((candidate) => candidate.id === id);

      return job && Object.assign(job, { getState: async () => (stateOf(id) === 'wait' ? 'waiting' : stateOf(id)) });
    }),
    getJobLogs: jest.fn(async () => ({ logs: [], count: 0 })),
    getJobSchedulers: jest.fn(async () => []),
  } as unknown as Queue & { getJobs: jest.Mock };
}
