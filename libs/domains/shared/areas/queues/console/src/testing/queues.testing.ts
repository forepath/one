import type {
  QueueJob,
  QueueJobDetails,
  QueueSchedule,
  QueueService,
  QueuesOverview,
  QueueSummary,
} from '@forepath/queues-api';

export function createTestQueue(change: Partial<QueueSummary> = {}): QueueSummary {
  return {
    name: 'billing',
    counts: { waiting: 2, active: 1, delayed: 0, failed: 0, completed: 9 },
    oldestWaitingSince: null,
    workers: 1,
    isLegacy: false,
    ...change,
  };
}

export function createTestService(change: Partial<QueueService> = {}): QueueService {
  return {
    id: 'billing-manager:worker',
    serviceName: 'billing-manager',
    role: 'worker',
    label: null,
    hostname: 'node-1',
    version: '1.0.0',
    state: 'online',
    lastSeenAt: '2027-01-01T10:00:00.000Z',
    unreachableSince: null,
    problem: null,
    waitingLines: [],
    ...change,
  };
}

export function createTestOverview(change: Partial<QueuesOverview> = {}): QueuesOverview {
  return {
    queues: [createTestQueue()],
    isSchedulerRunning: true,
    services: [createTestService()],
    groups: [],
    ...change,
  };
}

export function createTestSchedule(change: Partial<QueueSchedule> = {}): QueueSchedule {
  return {
    name: 'dunning',
    queue: 'schedule',
    isEnabled: true,
    everyMs: 3_600_000,
    pattern: null,
    timezone: null,
    lastRun: null,
    nextRunAt: null,
    ...change,
  };
}

export function createTestJob(change: Partial<QueueJob> = {}): QueueJob {
  return {
    id: 'dunning.1',
    queue: 'billing',
    name: 'dunning',
    kind: 'run',
    state: 'failed',
    attemptsMade: 3,
    maxAttempts: 3,
    createdAt: '2027-01-01T10:00:00.000Z',
    dueAt: null,
    startedAt: '2027-01-01T10:00:01.000Z',
    finishedAt: '2027-01-01T10:00:03.000Z',
    durationMs: 2_000,
    error: 'The bank did not answer',
    fields: { invoiceId: 'invoice-7' },
    ...change,
  };
}

export function createTestJobDetails(change: Partial<QueueJobDetails> = {}): QueueJobDetails {
  return { ...createTestJob(), notes: [], ...change };
}

/** jsdom has no `matchMedia`, which the tables and modals ask. */
export function provideMatchMedia(): void {
  window.matchMedia ??= (media) =>
    ({
      matches: false,
      media,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }) as unknown as MediaQueryList;
}
