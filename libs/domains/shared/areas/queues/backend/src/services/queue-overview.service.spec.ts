import type { ServiceInstanceRecord, UpdatesRedisStore } from '@forepath/shared/backend/feature-updates';
import type { JobEnqueuer } from '@forepath/shared/backend/util-queue';

import { createTestJob, createTestQueue, testRegistry } from '../testing/queues.testing';

import { QueueOverviewService } from './queue-overview.service';

describe('QueueOverviewService', () => {
  const service = (change: Partial<ServiceInstanceRecord>): ServiceInstanceRecord => ({
    instanceId: 'a',
    serviceName: 'billing-manager',
    role: 'worker',
    hostname: 'a',
    installedVersion: '1.0.0',
    updateState: 'up_to_date',
    lastHeartbeatAt: '2027-01-01T10:00:00.000Z',
    dependencies: { redis: 'healthy', queue: 'healthy', database: 'healthy', opensearch: 'healthy' },
    state: 'online',
    unreachableSince: null,
    ...change,
  });
  const read = (services: ServiceInstanceRecord[], legacyJobs = {}) =>
    new QueueOverviewService(
      {
        all: () => [
          createTestQueue('billing', { wait: [createTestJob({ id: '2', timestamp: Date.now() }), createTestJob()] }),
          createTestQueue('schedule'),
          createTestQueue('old', legacyJobs),
        ],
      } as unknown as JobEnqueuer,
      { listInstances: async () => services } as unknown as UpdatesRedisStore,
      testRegistry(),
      { list: async () => [{ name: 'node-agents', online: 3, offline: 1 }] },
    ).read();

  it('lists every registered queue with its jobs, its oldest waiting job and its workers', async () => {
    const overview = await read([
      service({ instanceId: '1', queues: ['*'] }),
      service({ instanceId: '2', queues: ['billing'] }),
      service({ instanceId: '3', queues: ['*'], state: 'unreachable' }),
      service({ instanceId: '4', role: 'scheduler', queues: [], runsSchedules: true }),
    ]);

    expect(overview.queues).toEqual([
      expect.objectContaining({ name: 'billing', workers: 2, oldestWaitingSince: '2027-01-01T10:00:00.000Z' }),
      expect.objectContaining({ name: 'schedule', workers: 1, oldestWaitingSince: null }),
    ]);
    expect(overview.queues[0].counts).toEqual({ waiting: 2, active: 0, delayed: 0, failed: 0, completed: 0 });
    expect(overview.isSchedulerRunning).toBe(true);
    expect(overview.groups).toEqual([{ name: 'node-agents', online: 3, offline: 1 }]);
  });

  it('shows a queue of the previous release until it is empty', async () => {
    const overview = await read([service({ queues: ['billing'] })], { delayed: [createTestJob()] });

    expect(overview.queues.at(-1)).toMatchObject({ name: 'old', isLegacy: true, workers: 1 });
  });

  it('keeps a stopped service in the list, and notices that no scheduler runs', async () => {
    const stopped = service({
      role: 'scheduler',
      runsSchedules: true,
      state: 'unreachable',
      unreachableSince: '2027-01-01T10:00:00.000Z',
      problem: 'refused for jane@example.com',
    });
    const overview = await read([stopped]);

    expect(overview.isSchedulerRunning).toBe(false);
    expect(overview.services).toEqual([
      expect.objectContaining({
        state: 'unreachable',
        unreachableSince: '2027-01-01T10:00:00.000Z',
        problem: 'refused for [EMAIL_REDACTED]',
      }),
    ]);
  });
});
