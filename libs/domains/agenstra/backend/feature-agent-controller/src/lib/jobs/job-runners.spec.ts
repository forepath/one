import { AgentHandoffFinder, agentHandoffJob, AgentHandoffRunner } from './agent-handoff.job';
import { AgentTaskFinder, agentTaskJob, AgentTaskRunner } from './agent-task.job';
import { AutonomousTicketFinder, AutonomousTicketRunner } from './autonomous-ticket.job';
import { ContextImportFinder, ContextImportRunner } from './context-import.job';
import { deploymentBatchSize } from './deployment-batch-size';
import { DeploymentHistorySyncRunner } from './deployment-history-sync.job';
import { DeploymentRunPollRunner } from './deployment-run-poll.job';
import { EgressEventsIngestFinder, EgressEventsIngestRunner } from './egress-events-ingest.job';
import { IsolationCapabilitiesFinder, IsolationCapabilitiesRunner } from './isolation-capabilities.job';
import { KnowledgeEmbeddingFinder, KnowledgeEmbeddingRunner } from './knowledge-embedding.job';
import { OpencodeConfigSyncFinder, OpencodeConfigSyncRunner } from './opencode-config-sync.job';
import { OpencodeLayerFilesSyncFinder, OpencodeLayerFilesSyncRunner } from './opencode-layer-files-sync.job';
import { OpencodeMcpServersRefreshRunner } from './opencode-mcp-servers-refresh.job';
import { OpencodeProvidersRefreshRunner } from './opencode-providers-refresh.job';
import { SearchIndexSyncRunner } from './search-index-sync.job';
import { SearchReindexFinder, searchReindexJob, SearchReindexRunner } from './search-reindex.job';
import { WorkspaceGraphSnapshotRunner } from './workspace-graph-snapshot.job';

type Runner = { run(payload: object): Promise<void> };
type AnyClass = new (...args: never[]) => object;

const create = <T>(type: AnyClass, ...services: unknown[]) => new type(...(services as never[])) as T;

describe('jobs of the agent controller', () => {
  const env = { ...process.env };
  const jobs = { enqueue: jest.fn(async (..._args: unknown[]) => undefined) };
  const publish = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = { ...env };
  });

  afterAll(() => {
    process.env = env;
  });

  it.each([
    [EgressEventsIngestFinder, EgressEventsIngestRunner, 'findClientIdsDue', 'ingestClient', 'clientId', 10],
    [IsolationCapabilitiesFinder, IsolationCapabilitiesRunner, 'findClientIdsDue', 'refresh', 'clientId', 25],
    [
      OpencodeLayerFilesSyncFinder,
      OpencodeLayerFilesSyncRunner,
      'findPendingTargetIds',
      'processTargetById',
      'targetId',
      20,
    ],
  ] as Array<[AnyClass, AnyClass, string, string, string, number]>)(
    '%p hands out one job each, as many as the setting allows',
    async (finder, runner, find, run, field, size) => {
      const service = { [find]: jest.fn(async () => ['a', 'b']), [run]: jest.fn(async () => undefined) };

      await expect(create<{ find(): Promise<object[]> }>(finder, service).find()).resolves.toEqual([
        { [field]: 'a' },
        { [field]: 'b' },
      ]);
      expect(service[find]).toHaveBeenCalledWith(size);
      await create<Runner>(runner, service).run({ [field]: 'a' });
      expect(service[run]).toHaveBeenCalledWith('a');
    },
  );

  it('lets waiting agents go ahead of those with an old configuration', async () => {
    const service = {
      findPendingTargetIds: jest.fn(async () => ['p1']),
      reconcileOutdatedSyncedTargets: jest.fn(async () => ['p1', 'o1', 'o2']),
      processTargetById: jest.fn(),
    };

    process.env.OPENCODE_CONFIG_SYNC_BATCH_SIZE = '2';
    await expect(new OpencodeConfigSyncFinder(service as never).find()).resolves.toEqual([
      { targetId: 'p1' },
      { targetId: 'o1' },
    ]);
    expect(service.reconcileOutdatedSyncedTargets).toHaveBeenCalledWith(1);

    process.env.OPENCODE_CONFIG_SYNC_BATCH_SIZE = '1';
    await new OpencodeConfigSyncFinder(service as never).find();
    expect(service.reconcileOutdatedSyncedTargets).toHaveBeenCalledTimes(1);
    await new OpencodeConfigSyncRunner(service as never).run({ targetId: 'p1' });
    expect(service.processTargetById).toHaveBeenCalledWith('p1');
  });

  it('enqueues tasks in the transaction that claims them, after it has closed lost runs', async () => {
    const occurrence = { taskId: 't', scheduledFor: '2027-01-01T00:00:00.000Z', trigger: 'schedule' as const };
    const order: string[] = [];
    const tasks = {
      failStaleRuns: jest.fn(async () => void order.push('stale')),
      claimDueOccurrences: jest.fn(async (_limit: number, enqueue: (o: typeof occurrence) => Promise<void>) => {
        order.push('claim');
        await enqueue(occurrence);
      }),
      executeOccurrence: jest.fn(),
    };

    await new AgentTaskFinder(tasks as never, jobs as never).find();
    expect(order).toEqual(['stale', 'claim']);
    expect(jobs.enqueue.mock.calls[0].slice(0, 2)).toEqual([
      expect.objectContaining({ unitName: 'agent-task.unit' }),
      occurrence,
    ]);
    expect(agentTaskJob.id?.(occurrence)).toEqual(['agent-task', 't', Date.parse(occurrence.scheduledFor)]);
    await new AgentTaskRunner(tasks as never).run(occurrence);
    expect(tasks.executeOccurrence).toHaveBeenCalledWith(occurrence);
  });

  it('gives a missing delivery of a handoff an id of its own', async () => {
    const handoffs = {
      sweep: jest.fn(async (enqueue: (h: object, o?: object) => Promise<void>) => {
        await enqueue({ handoffId: 'h1' });
        await enqueue({ handoffId: 'h2' }, { delivery: true });
      }),
      executeHandoff: jest.fn(),
    };

    await new AgentHandoffFinder(handoffs as never, jobs as never).find();
    expect(jobs.enqueue.mock.calls.map(([, payload, options]) => [payload, options])).toEqual([
      [{ handoffId: 'h1' }, {}],
      [{ handoffId: 'h2' }, { id: ['agent-handoff', 'h2', 'delivery'] }],
    ]);
    expect(agentHandoffJob.id?.({ handoffId: 'h1' })).toEqual(['agent-handoff', 'h1']);
    await new AgentHandoffRunner(handoffs as never).run({ handoffId: 'h1' });
    expect(handoffs.executeHandoff).toHaveBeenCalledWith({ handoffId: 'h1' });
  });

  it('starts work on tickets', async () => {
    const ticket = { ticket_id: 't', client_id: 'c', agent_id: 'a' };
    const runs = { findCandidateIds: jest.fn(async () => [ticket]), tryStartRunForCandidate: jest.fn() };

    await expect(new AutonomousTicketFinder(runs as never).find()).resolves.toEqual([ticket]);
    expect(runs.findCandidateIds).toHaveBeenCalledWith(5);
    await new AutonomousTicketRunner(runs as never).run(ticket);
    expect(runs.tryStartRunForCandidate).toHaveBeenCalledWith(ticket);
  });

  it('imports a limited number of items per source', async () => {
    const configs = { findEnabledForSchedulerBatch: jest.fn(async () => [{ id: 'c1' }]) };
    const imports = { runConfigById: jest.fn() };

    await expect(new ContextImportFinder(configs as never).find()).resolves.toEqual([{ configId: 'c1' }]);
    expect(configs.findEnabledForSchedulerBatch).toHaveBeenCalledWith(3);
    await new ContextImportRunner(imports as never).run({ configId: 'c1' });
    expect(imports.runConfigById).toHaveBeenCalledWith('c1', 25);
  });

  it('prepares all pages of the knowledge tree', async () => {
    const pages = ['1', '2', '3'].map((nodeId) => ({ clientId: 'c', nodeId, title: 't', content: 'x' }));
    const index = {
      findPageIdsBatch: jest.fn(async (offset: number, size: number) => pages.slice(offset, offset + size)),
      reindexPage: jest.fn(),
    };
    const found: object[] = [];

    process.env.KNOWLEDGE_EMBEDDINGS_PAGE_BATCH_SIZE = '2';

    for await (const page of new KnowledgeEmbeddingFinder(index as never).find()) found.push(page);

    expect(found).toEqual(pages);
    await new KnowledgeEmbeddingRunner(index as never).run(pages[0]);
    expect(index.reindexPage).toHaveBeenCalledWith('c', '1', 't', 'x');
  });

  it.each([
    [undefined, 50],
    ['10', 10],
    ['0', 50],
    ['x', 50],
  ])('reads the batch of deployments %p as %p', (raw, expected) => {
    delete process.env.DEPLOYMENT_RUN_POLL_BATCH;

    if (raw) process.env.DEPLOYMENT_RUN_POLL_BATCH = raw;

    expect(deploymentBatchSize()).toBe(expected);
  });

  it('calls the services of the jobs that find nothing first', async () => {
    const service = {
      pollActiveRuns: jest.fn(),
      syncHistory: jest.fn(),
      refreshFromModelsDev: jest.fn(),
      refreshFromOfficialRegistry: jest.fn(),
      runDirtyRebuild: jest.fn(),
    };

    for (const runner of [
      DeploymentRunPollRunner,
      DeploymentHistorySyncRunner,
      OpencodeProvidersRefreshRunner,
      OpencodeMcpServersRefreshRunner,
      WorkspaceGraphSnapshotRunner,
    ]) {
      await create<Runner>(runner, service).run({ clientId: 'c' });
    }

    for (const method of Object.values(service)) expect(method).toHaveBeenCalledTimes(1);

    expect(service.runDirtyRebuild).toHaveBeenCalledWith('c');
  });

  describe('search', () => {
    const searchIndex = {
      isEnabled: jest.fn(() => true),
      reindexBatch: jest.fn(async () => ({ hasMore: false })),
      upsert: jest.fn(async (..._args: unknown[]) => undefined),
      delete: jest.fn(async () => undefined),
    };
    const finder = new SearchReindexFinder(searchIndex as never, { publish } as never, jobs as never);
    const runner = new SearchReindexRunner(searchIndex as never, { publish } as never, jobs as never);
    const sync = new SearchIndexSyncRunner(searchIndex as never, { publish } as never);
    const events = () => publish.mock.calls.map(([event]) => event);

    it('starts one job per kind of record and announces it', async () => {
      await finder.find();
      expect(events()).toEqual(['search.reindex.started', 'search.reindex.completed']);
      expect(jobs.enqueue).toHaveBeenCalledWith(searchReindexJob, { entityType: 'tickets', offset: 0, limit: 100 });

      jobs.enqueue.mockRejectedValueOnce(new Error('down'));
      await expect(finder.find()).rejects.toThrow('down');
      expect(events()).toContain('search.reindex.failed');
    });

    it('does nothing without a search server', async () => {
      searchIndex.isEnabled.mockReturnValueOnce(false);
      await finder.find();
      expect(jobs.enqueue).not.toHaveBeenCalled();
      expect(publish).not.toHaveBeenCalled();
    });

    it('goes on with the next page and reports an error', async () => {
      const page = { entityType: 'tickets', offset: 100, limit: 50 };

      searchIndex.reindexBatch.mockResolvedValueOnce({ hasMore: true });
      await runner.run(page);
      expect(jobs.enqueue).toHaveBeenCalledWith(searchReindexJob, { ...page, offset: 150 });
      await runner.run(page);
      expect(jobs.enqueue).toHaveBeenCalledTimes(1);
      await runner.run({ ...page, entityType: 'unknown' });
      expect(searchIndex.reindexBatch).toHaveBeenCalledTimes(2);

      searchIndex.reindexBatch.mockRejectedValueOnce(new Error('down'));
      await expect(runner.run(page)).rejects.toThrow('down');
      expect(events()).toEqual(['search.reindex.failed']);
    });

    it('writes and deletes single records', async () => {
      const record = { entityType: 'tickets', id: 'x' };

      await sync.run({ ...record, action: 'upsert', document: { title: 'T' } });
      expect(searchIndex.upsert).toHaveBeenCalledWith('tickets', { title: 'T', id: 'x', entityType: 'tickets' });
      await sync.run({ ...record, action: 'delete' });
      expect(searchIndex.delete).toHaveBeenCalledWith('tickets', 'x');
      await sync.run({ ...record, entityType: 'unknown', action: 'delete' });
      expect(searchIndex.delete).toHaveBeenCalledTimes(1);
      await expect(sync.run({ ...record, action: 'upsert' })).rejects.toThrow('Missing document');
      expect(events()).toEqual(['search.document.sync_failed']);
    });
  });
});
