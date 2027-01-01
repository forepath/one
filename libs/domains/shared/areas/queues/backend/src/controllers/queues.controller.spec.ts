import type { QueuesOverview } from '@forepath/queues-api';
import { UpdatesRedisStore } from '@forepath/shared/backend/feature-updates';
import { LiveService } from '@forepath/shared/backend/util-live';
import { Controller, type INestApplication, Module, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Request } from 'express';

import { QUEUES_ACCESS } from '../constants/queues.tokens';
import { QueuesGuard } from '../guards/queues.guard';
import { QueueJobsService } from '../services/queue-jobs.service';
import { QueueOverviewService } from '../services/queue-overview.service';
import { QueueSchedulesService } from '../services/queue-schedules.service';

import { QueuesController } from './queues.controller';

describe('QueuesController', () => {
  const access = {
    isAllowed: ({ headers }: Request) => headers['x-admin'] === 'yes',
    nameOf: async () => 'Jane',
    record: jest.fn(async () => undefined),
  };
  const overview = { read: jest.fn(async () => ({ queues: [] }) as unknown as QueuesOverview) };
  const jobs = { list: jest.fn(async () => ({ items: [] })), get: jest.fn(), retry: jest.fn() };
  const schedules = { list: jest.fn(async () => []), runNow: jest.fn() };
  let app: INestApplication;
  let url: string;

  beforeAll(async () => {
    Controller('admin/queues')(QueuesController);

    @Module({
      controllers: [QueuesController],
      providers: [
        QueuesGuard,
        { provide: QUEUES_ACCESS, useValue: access },
        { provide: QueueOverviewService, useValue: overview },
        { provide: QueueJobsService, useValue: jobs },
        { provide: QueueSchedulesService, useValue: schedules },
        { provide: UpdatesRedisStore, useValue: {} },
        { provide: LiveService, useValue: {} },
      ],
    })
    class TestModule {}

    app = (await Test.createTestingModule({ imports: [TestModule] }).compile()).createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true }));
    await app.listen(0, '127.0.0.1');
    url = `${await app.getUrl()}/admin/queues`;
  });

  afterAll(() => app.close());

  beforeEach(() => jest.clearAllMocks());

  const call = async (method: 'GET' | 'POST', path: string, isAdmin = true): Promise<number> =>
    (await fetch(`${url}${path}`, { method, headers: isAdmin ? { 'x-admin': 'yes' } : {} })).status;

  it('refuses everyone without the right, on every route', async () => {
    for (const path of ['', '/schedules', '/billing/jobs', '/billing/jobs/1']) {
      await expect(call('GET', path, false)).resolves.toBe(403);
    }

    await expect(call('POST', '/billing/jobs/1/retry', false)).resolves.toBe(403);
    await expect(call('POST', '/schedules/cleanup/run', false)).resolves.toBe(403);
    expect(jobs.retry).not.toHaveBeenCalled();
  });

  it('does not take the schedules for a queue', async () => {
    await expect(call('GET', '/schedules')).resolves.toBe(200);

    expect(schedules.list).toHaveBeenCalled();
    expect(jobs.list).not.toHaveBeenCalled();
  });

  it('records who has retried a job or started a schedule', async () => {
    const retry = { kind: 'retry', queue: 'billing', jobName: 'dunning', jobId: '1' };
    const run = { kind: 'run-schedule', queue: 'schedule', jobName: 'cleanup', jobId: '2' };

    jobs.retry.mockResolvedValue(retry);
    schedules.runNow.mockResolvedValue(run);
    await expect(call('POST', '/billing/jobs/1/retry')).resolves.toBe(202);
    await expect(call('POST', '/schedules/cleanup/run')).resolves.toBe(202);

    expect(jobs.retry).toHaveBeenCalledWith('billing', '1', 'Jane');
    expect(schedules.runNow).toHaveBeenCalledWith('cleanup', 'Jane');
    expect(access.record.mock.calls.map(([action]: unknown[]) => action)).toEqual([retry, run]);
  });

  it('passes the filters on', async () => {
    await expect(call('GET', '/billing/jobs?state=failed&limit=5')).resolves.toBe(200);
    expect(jobs.list).toHaveBeenCalledWith(
      'billing',
      expect.objectContaining({ state: 'failed', limit: 5, offset: 0 }),
    );
    await expect(call('GET', '/billing/jobs?state=other')).resolves.toBe(400);
  });
});
