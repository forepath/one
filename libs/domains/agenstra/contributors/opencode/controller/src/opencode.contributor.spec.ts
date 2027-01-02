import { findHiddenFieldsInId, resolveSchedule } from '@forepath/shared/backend/util-queue';

import opencode from './opencode.contributor';

describe('opencode in the agent controller', () => {
  const env = { ...process.env };
  const jobs = opencode.queueJobs ?? [];

  beforeEach(() => {
    process.env = {};
  });

  afterAll(() => {
    process.env = env;
  });

  it('keeps the queues and the schedules of its jobs', () => {
    const plans = jobs.map(({ name, queue, schedule }) => [name, queue, schedule && resolveSchedule(schedule)]);

    expect(plans).toEqual([
      ['opencode-config-sync', 'workspaces', expect.objectContaining({ everyMs: 30_000 })],
      ['opencode-layer-files-sync', 'workspaces', expect.objectContaining({ everyMs: 30_000 })],
      ['opencode-mcp-servers.refresh', 'maintenance', expect.objectContaining({ everyMs: 86_400_000 })],
      ['opencode-providers.refresh', 'maintenance', expect.objectContaining({ everyMs: 86_400_000 })],
    ]);
  });

  it.each([
    ['OPENCODE_PROVIDERS_REFRESH_INTERVAL_MS', 'opencode-providers.refresh'],
    ['OPENCODE_MCP_SERVERS_REFRESH_INTERVAL_MS', 'opencode-mcp-servers.refresh'],
  ])('%s=0 switches off %s', (setting, name) => {
    const schedule = jobs.find((job) => job.name === name)?.schedule;

    process.env[setting] = '0';
    expect(schedule).toBeDefined();
    expect(schedule && resolveSchedule(schedule)).toBeUndefined();
  });

  it('shows nothing in the id of a job that the job does not name as visible', () => {
    expect(jobs.flatMap((job) => findHiddenFieldsInId(job))).toEqual([]);
  });

  it('can build every finder and runner, whatever is imported first', () => {
    for (const type of jobs.flatMap(({ find, run }) => (find ? [find, run] : [run]))) {
      const needed: unknown[] = Reflect.getMetadata('design:paramtypes', type) ?? [];

      // A circular import leaves `undefined` here, and the worker would not start.
      expect([type.name, needed.includes(undefined)]).toEqual([type.name, false]);
    }
  });
});
