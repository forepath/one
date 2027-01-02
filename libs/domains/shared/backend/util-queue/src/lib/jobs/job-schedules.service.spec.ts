import type { Queue } from 'bullmq';

import * as repeatables from '../register-repeatable-coordinator-job';

import { defineJob } from './job-definition';
import type { JobEnqueuer } from './job-enqueuer.service';
import { JobRegistry } from './job-registry';
import { JobSchedulesService, resolveSchedule } from './job-schedules.service';

class Runner {
  async run(): Promise<void> {
    return undefined;
  }
}

describe('resolveSchedule', () => {
  it('reads intervals from the setting, as milliseconds or text', () => {
    const schedule = { every: '60s', setting: 'X' } as const;

    expect(resolveSchedule(schedule, {})).toEqual({ everyMs: 60_000 });
    expect(resolveSchedule(schedule, { X: '5000' })).toEqual({ everyMs: 5_000 });
    expect(resolveSchedule(schedule, { X: '15m' })).toEqual({ everyMs: 900_000 });
    expect(resolveSchedule(schedule, { X: 'often' })).toEqual({ everyMs: 60_000 });
  });

  it('switches off with 0 only where that is intended', () => {
    expect(resolveSchedule({ every: '60s', setting: 'X' }, { X: '0' })).toEqual({ everyMs: 60_000 });
    expect(resolveSchedule({ every: '60s', setting: 'X', zeroDisables: true }, { X: '0' })).toBeUndefined();
    expect(resolveSchedule({ every: '60s', setting: 'X', zeroDisables: true }, { X: '-1' })).toBeUndefined();
    expect(resolveSchedule({ every: '60s', enabled: () => false }, {})).toBeUndefined();
  });

  it('reads cron times and time zones; blank settings count as unset', () => {
    const schedule = { cron: '0 0 * * *', setting: 'X', tz: 'Europe/Berlin', tzSetting: 'TZ_X' };

    expect(resolveSchedule(schedule, { X: ' ', TZ_X: '' })).toEqual({ pattern: '0 0 * * *', tz: 'Europe/Berlin' });
    expect(resolveSchedule(schedule, { X: '5 * * * *', TZ_X: 'UTC' })).toEqual({ pattern: '5 * * * *', tz: 'UTC' });
    expect(resolveSchedule({ cron: '0 0 * * *' }, {})).toEqual({ pattern: '0 0 * * *' });
  });
});

describe('JobSchedulesService', () => {
  const queues = [{ name: 'schedule' }, { name: 'billing' }];
  const job = (name: string, options = {}) =>
    defineJob({ name, queue: 'billing', run: Runner, timeout: '1m', schedule: { every: '1m' }, ...options });
  let register: jest.SpyInstance;
  let remove: jest.SpyInstance;

  beforeEach(() => {
    register = jest.spyOn(repeatables, 'registerRepeatableCoordinatorJob').mockResolvedValue();
    remove = jest.spyOn(repeatables, 'removeRepeatableCoordinatorJob').mockResolvedValue();
  });

  afterEach(() => jest.restoreAllMocks());

  const start = (jobs: ReturnType<typeof job>[], legacy: string[] = []) =>
    new JobSchedulesService(
      new JobRegistry(queues, jobs),
      { queue: (name: string) => ({ name }) } as unknown as JobEnqueuer,
      [{ name: 'gone.coordinator', scheduleId: 'coordinator.gone' }],
      legacy.map((name) => ({ name }) as Queue),
    ).onModuleInit();

  it('starts finders in the schedule queue and short work in its own', async () => {
    await start([job('a', { per: 'tenant' }), job('b', { unitName: 'b' })]);

    expect(
      register.mock.calls.map(([options]) => [options.queue.name, options.name, options.coordinatorJobId]),
    ).toEqual([
      ['schedule', 'a.coordinator', 'coordinator.a'],
      ['billing', 'b', 'coordinator.b'],
    ]);
  });

  it('removes a schedule that is switched off', async () => {
    await start([job('a', { schedule: { every: '1m', enabled: () => false } })]);

    expect(register).not.toHaveBeenCalled();
    expect(remove).toHaveBeenCalledWith({ name: 'billing' }, 'a.unit', 'coordinator.a');
  });

  it('removes moved and retired schedules from the old queues, but not those that stay there', async () => {
    await start([job('a', { per: 'tenant' }), job('b', { unitName: 'b' })], ['billing', 'old']);

    expect(remove.mock.calls.map(([queue, , id]) => `${queue.name}/${id}`)).toEqual([
      'billing/coordinator.gone',
      'billing/coordinator.a',
      'old/coordinator.gone',
      'old/coordinator.a',
      'old/coordinator.b',
    ]);
  });
});
