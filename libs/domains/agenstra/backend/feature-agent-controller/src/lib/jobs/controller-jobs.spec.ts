import { findHiddenFieldsInId, JobRegistry, resolveSchedule } from '@forepath/shared/backend';

import { CONTROLLER_LEGACY_QUEUES, CONTROLLER_QUEUES, CONTROLLER_RETIRED_SCHEDULES } from '../queue/controller-queues';

import { CONTROLLER_JOBS } from './controller-jobs';

type Expected = { queue: string; every?: number | string; names: string[] };

const pair = (name: string) => [`${name}.coordinator`, `${name}.unit`];
/** What the single queue of the previous release knew. */
const PREVIOUS: Record<string, Expected> = {
  'agent-task': { queue: 'agent-runs', every: 30_000, names: pair('agent-task') },
  'autonomous-ticket': { queue: 'agent-runs', every: 60_000, names: pair('autonomous-ticket') },
  'agent-handoff': { queue: 'agent-handoffs', every: 60_000, names: pair('agent-handoff') },
  'opencode-config-sync': { queue: 'workspaces', every: 30_000, names: pair('opencode-config-sync') },
  'opencode-layer-files-sync': { queue: 'workspaces', every: 30_000, names: pair('opencode-layer-files-sync') },
  'egress-events-ingest': { queue: 'workspaces', every: 30_000, names: pair('egress-events-ingest') },
  'isolation-capabilities': { queue: 'workspaces', every: 900_000, names: pair('isolation-capabilities') },
  'deployment-run-poll': { queue: 'deployments', every: 30_000, names: ['deployment-run-poll.coordinator'] },
  'deployment-history-sync': { queue: 'deployments', every: 300_000, names: ['deployment-history-sync.coordinator'] },
  'context-import': { queue: 'knowledge', every: 120_000, names: pair('context-import') },
  'knowledge-embedding': { queue: 'knowledge', every: 3_600_000, names: pair('knowledge-embedding') },
  'workspace-graph-snapshot': { queue: 'knowledge', names: ['workspace-graph-snapshot.unit'] },
  'search-reindex': { queue: 'maintenance', every: 900_000, names: pair('search-reindex') },
  'search-index-sync': { queue: 'maintenance', names: ['search-index-sync.unit'] },
  'opencode-providers.refresh': { queue: 'maintenance', every: 86_400_000, names: ['opencode-providers.refresh'] },
  'opencode-mcp-servers.refresh': { queue: 'maintenance', every: 86_400_000, names: ['opencode-mcp-servers.refresh'] },
  'webhook-delivery-retention': {
    queue: 'maintenance',
    every: 3_600_000,
    names: ['webhook-delivery-retention.coordinator'],
  },
  'update-check': { queue: 'maintenance', every: '0 0 * * *', names: ['update-check'] },
  'email-deliver': { queue: 'emails', names: ['email-deliver'] },
  'webhook-deliver': { queue: 'webhooks', names: ['webhook-deliver'] },
};
const ADDED = 'queue-history-cleanup';

describe('agent controller jobs', () => {
  const env = { ...process.env };

  beforeEach(() => {
    process.env = {};
  });

  afterAll(() => {
    process.env = env;
  });

  it('shows nothing in the id of a job that the job does not name as visible', () => {
    const hidden = CONTROLLER_JOBS.map((job) => ({ job: job.name, fields: findHiddenFieldsInId(job) }));

    expect(hidden.filter(({ fields }) => fields.length > 0)).toEqual([]);
  });

  it('still knows every job of the previous release, and only once', () => {
    const names = new JobRegistry(CONTROLLER_QUEUES, CONTROLLER_JOBS).names();

    expect(new Set(names).size).toBe(names.length);
    expect(names.filter((name) => !name.startsWith(ADDED)).sort()).toEqual(
      Object.values(PREVIOUS)
        .flatMap((expected) => expected.names)
        .sort(),
    );
  });

  it('puts each job into its queue and keeps the schedules', () => {
    for (const { name, queue, schedule } of CONTROLLER_JOBS) {
      if (name === ADDED) continue;

      const plan = schedule && resolveSchedule(schedule);
      const every = plan && ('pattern' in plan ? plan.pattern : plan.everyMs);

      expect([name, queue, every]).toEqual([name, PREVIOUS[name].queue, PREVIOUS[name].every]);
    }
  });

  it.each([
    ['EGRESS_EVENTS_INGEST_INTERVAL_MS', 'egress-events-ingest'],
    ['ISOLATION_CAPABILITIES_INTERVAL_MS', 'isolation-capabilities'],
    ['CONTEXT_IMPORT_SCHEDULER_INTERVAL_MS', 'context-import'],
    ['KNOWLEDGE_EMBEDDINGS_REINDEX_INTERVAL_MS', 'knowledge-embedding'],
    ['SEARCH_REINDEX_INTERVAL', 'search-reindex'],
    ['OPENCODE_PROVIDERS_REFRESH_INTERVAL_MS', 'opencode-providers.refresh'],
    ['OPENCODE_MCP_SERVERS_REFRESH_INTERVAL_MS', 'opencode-mcp-servers.refresh'],
    ['DEPLOYMENT_RUN_POLL_INTERVAL_MS', 'deployment-run-poll'],
    ['DEPLOYMENT_HISTORY_SYNC_INTERVAL_MS', 'deployment-history-sync'],
  ])('%s=0 switches off %s', (setting, name) => {
    const schedule = CONTROLLER_JOBS.find((job) => job.name === name)?.schedule;

    expect(schedule && resolveSchedule(schedule)).toBeDefined();
    process.env[setting] = '0';
    expect(schedule && resolveSchedule(schedule)).toBeUndefined();
  });

  it('gives agents at least the time their own limits allow', () => {
    const limit = (name: string) => CONTROLLER_JOBS.find((job) => job.name === name)?.timeoutMs() ?? 0;

    process.env.AGENT_TASK_RUN_TIMEOUT_MS = '7200000';
    process.env.AGENT_HANDOFF_TURN_TIMEOUT_MS = '7200000';
    expect(limit('agent-task')).toBeGreaterThan(7_200_000);
    expect(limit('agent-handoff')).toBeGreaterThan(3 * 7_200_000);
    expect(limit('autonomous-ticket')).toBeGreaterThan(86_400_000);
  });

  it('keeps the jobs of agents for ten minutes when the process is busy', () => {
    const locks = Object.fromEntries(
      [...CONTROLLER_QUEUES, ...CONTROLLER_LEGACY_QUEUES].map((queue) => [
        queue.name,
        'lockDurationMs' in queue ? queue.lockDurationMs : undefined,
      ]),
    );

    expect(locks).toMatchObject({
      'agent-runs': 600_000,
      'agent-handoffs': 600_000,
      knowledge: 600_000,
      'agent-controller': 600_000,
      emails: undefined,
    });
    expect(CONTROLLER_RETIRED_SCHEDULES).toHaveLength(2);
  });

  it('shows administrators neither page contents nor search documents', () => {
    const visible = CONTROLLER_JOBS.flatMap((job) => (job.visible ?? []) as string[]);

    expect(visible).toEqual(expect.not.arrayContaining(['content', 'title', 'document']));
  });

  it('can build every finder and runner, whatever is imported first', () => {
    for (const type of CONTROLLER_JOBS.flatMap(({ find, run }) => (find ? [find, run] : [run]))) {
      const needed: unknown[] = Reflect.getMetadata('design:paramtypes', type) ?? [];

      // A circular import leaves `undefined` here, and the worker would not start.
      expect([type.name, needed.includes(undefined)]).toEqual([type.name, false]);
    }
  });
});
