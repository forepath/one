import type { Provider } from '@nestjs/common';

import { defineJob } from './job-definition';
import { JobHistoryService } from './job-history.service';
import { JobRegistry } from './job-registry';
import { JobSchedulesService } from './job-schedules.service';
import { JobsModule } from './jobs.module';

class Finder {
  async find(): Promise<object[]> {
    return [];
  }
}
class Runner {
  async run(): Promise<void> {
    return undefined;
  }
}

describe('JobsModule', () => {
  const env = { ...process.env };

  afterEach(() => {
    process.env = { ...env };
  });

  const names = (role: string, settings: Record<string, string> = {}) => {
    Object.assign(process.env, { QUEUE_ROLE: role, ...settings });

    const { providers = [] } = JobsModule.register({
      queues: [{ name: 'schedule' }, { name: 'billing' }, { name: 'emails' }],
      legacyQueues: [{ name: 'billing' }, { name: 'old' }],
      jobs: [defineJob({ name: 'a', queue: 'billing', find: Finder, run: Runner, timeout: '1m' })],
    });

    return providers.map((provider: Provider) =>
      typeof provider === 'function'
        ? provider.name
        : ((provider.provide as { name?: string })?.name ?? String(provider.provide)),
    );
  };

  it('starts a worker for every queue and for the old ones that are not among them', () => {
    expect(names('worker').filter((name) => name.startsWith('QueueProcessor'))).toEqual([
      'QueueProcessor(schedule)',
      'QueueProcessor(billing)',
      'QueueProcessor(emails)',
      'QueueProcessor(old)',
    ]);
    expect(names('worker')).toEqual(expect.arrayContaining(['Finder', 'Runner', JobHistoryService.name]));
    expect(names('worker')).not.toContain(JobSchedulesService.name);
  });

  it('starts only the listed queues, but still empties the old one', () => {
    expect(
      names('worker', { QUEUE_WORKER_QUEUES: 'emails' }).filter((name) => name.startsWith('QueueProcessor')),
    ).toEqual(['QueueProcessor(emails)', 'QueueProcessor(old)']);
  });

  it('knows the jobs of areas, but leaves their finders and runners to them', () => {
    class AreaRunner extends Runner {}

    process.env.QUEUE_ROLE = 'worker';

    const { providers = [] } = JobsModule.register({
      queues: [{ name: 'schedule' }, { name: 'billing' }],
      jobs: [],
      registeredJobs: [defineJob({ name: 'area.job', queue: 'billing', run: AreaRunner, timeout: '1m' })],
    });
    const registry = providers.find(
      (provider): provider is { provide: typeof JobRegistry; useValue: JobRegistry } =>
        typeof provider === 'object' && provider.provide === JobRegistry,
    );

    expect(registry?.useValue.find('area.job.unit')?.definition.run).toBe(AreaRunner);
    expect(providers).not.toContain(AreaRunner);
  });

  it('registers schedules in the scheduler only, and nothing in the API', () => {
    expect(names('scheduler')).toEqual(['JobRegistry', JobSchedulesService.name]);
    expect(names('api')).toEqual(['JobRegistry']);
    expect(names('all')).toEqual(expect.arrayContaining([JobSchedulesService.name, 'QueueProcessor(emails)']));
  });
});
