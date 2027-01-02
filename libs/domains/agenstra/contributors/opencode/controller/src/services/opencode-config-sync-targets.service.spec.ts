import { NotFoundException } from '@nestjs/common';

import { OpencodeConfigSyncTargetsService } from './opencode-config-sync-targets.service';

describe('OpencodeConfigSyncTargetsService platform policy', () => {
  const policy = (mode: string, deny: string[] = []) =>
    ({
      egress: {
        mode,
        allowHosts: [],
        denyHosts: deny.map((value) => ({ value, source: 'global' })),
        denyUrlPatterns: [],
        networkAllow: [],
        blockPrivateNetworks: true,
        blockIpLiterals: false,
        logAllowed: true,
        scalarSources: { mode: 'global', blockPrivateNetworks: null, blockIpLiterals: null, logAllowed: null },
      },
      messageFilters: [],
    }) as never;

  function buildService(syncResult: Record<string, unknown>, target: Record<string, unknown>) {
    const saved: Array<Record<string, unknown>> = [];
    const targetsRepo = {
      findById: jest.fn().mockResolvedValue(target),
      save: jest.fn(async (value: Record<string, unknown>) => {
        saved.push({ ...value });

        return value;
      }),
    };
    const effectiveConfigSync = { syncAgent: jest.fn().mockResolvedValue(syncResult) };
    const publisher = { publishEgressPolicy: jest.fn(), publishAgentConfigSyncFailed: jest.fn() };
    const service = new OpencodeConfigSyncTargetsService(
      targetsRepo as never,
      effectiveConfigSync as never,
      {} as never,
      {} as never,
      publisher as never,
    );

    return { service, publisher, saved };
  }

  it('stores whitelisted models the worker did not offer and clears them on the next clean sync', async () => {
    const target = { id: 't1', clientId: 'c1', agentId: 'a1', syncStatus: 'pending', desiredRevision: 'r1' };
    const { service, saved } = buildService({ ok: true, unavailableModels: ['opencode/glm-5-free'] }, target);

    await service.syncTargetById('t1');

    expect(saved[0]).toEqual(
      expect.objectContaining({ syncStatus: 'synced', unavailableModels: ['opencode/glm-5-free'] }),
    );

    const clean = buildService({ ok: true, unavailableModels: [] }, { ...target, syncStatus: 'pending' });

    await clean.service.syncTargetById('t1');
    expect(clean.saved[0]['unavailableModels']).toBeNull();
  });

  it('publishes egress.policy_applied once per new egress revision', async () => {
    const target = { id: 't1', clientId: 'c1', agentId: 'a1', syncStatus: 'pending', desiredRevision: 'r1' };
    const { service, publisher, saved } = buildService({ ok: true, platformPolicy: policy('enforce') }, target);

    await service.syncTargetById('t1');

    expect(publisher.publishEgressPolicy).toHaveBeenCalledWith(
      'egress.policy_applied',
      'c1',
      expect.objectContaining({ agentId: 'a1', mode: 'enforce' }),
    );
    expect(saved[0]['appliedEgressRevision']).toEqual(expect.any(String));

    publisher.publishEgressPolicy.mockClear();
    Object.assign(target, { syncStatus: 'pending', appliedEgressRevision: saved[0]['appliedEgressRevision'] });
    await service.syncTargetById('t1');
    expect(publisher.publishEgressPolicy).not.toHaveBeenCalled();
  });

  it('does not notify the initial default (off) policy', async () => {
    const { service, publisher } = buildService(
      { ok: true, platformPolicy: policy('off') },
      { id: 't1', clientId: 'c1', agentId: 'a1', syncStatus: 'pending', desiredRevision: 'r1' },
    );

    await service.syncTargetById('t1');

    expect(publisher.publishEgressPolicy).not.toHaveBeenCalled();
  });

  it('publishes egress.policy_failed for new egress errors only', async () => {
    const target = { id: 't1', clientId: 'c1', agentId: 'a1', syncStatus: 'pending', desiredRevision: 'r1' };
    const error = 'Egress policy not applied: squid configuration rejected';
    const { service, publisher } = buildService({ ok: false, error, platformPolicy: policy('enforce') }, target);

    await service.syncTargetById('t1');
    expect(publisher.publishEgressPolicy).toHaveBeenCalledWith(
      'egress.policy_failed',
      'c1',
      expect.objectContaining({ error }),
    );

    publisher.publishEgressPolicy.mockClear();
    Object.assign(target, { syncStatus: 'failed', lastError: error });
    await service.syncTargetById('t1');
    expect(publisher.publishEgressPolicy).not.toHaveBeenCalled();
  });

  it('publishes agent_config.sync_failed once per distinct hard failure, with a generic code only', async () => {
    const target = { id: 't1', clientId: 'c1', agentId: 'a1', syncStatus: 'pending', desiredRevision: 'r1' };
    const error = 'apply failed: http://internal-host:4096 refused';
    const { service, publisher } = buildService({ ok: false, error, platformPolicy: policy('enforce') }, target);

    await service.syncTargetById('t1');
    expect(publisher.publishAgentConfigSyncFailed).toHaveBeenCalledWith({
      clientId: 'c1',
      agentId: 'a1',
      revision: 'r1',
      target: 'config',
      code: 'apply_failed',
    });
    expect(JSON.stringify(publisher.publishAgentConfigSyncFailed.mock.calls)).not.toContain('internal-host');

    publisher.publishAgentConfigSyncFailed.mockClear();
    await service.syncTargetById('t1');
    expect(publisher.publishAgentConfigSyncFailed).not.toHaveBeenCalled();
  });

  it('does not publish agent_config.sync_failed for deferred retries', async () => {
    const target = { id: 't1', clientId: 'c1', agentId: 'a1', syncStatus: 'pending', desiredRevision: 'r1' };
    const { service, publisher } = buildService({ ok: false, defer: true, error: 'not running' }, target);

    await service.syncTargetById('t1');
    expect(publisher.publishAgentConfigSyncFailed).not.toHaveBeenCalled();
  });
});

describe('OpencodeConfigSyncTargetsService stale targets', () => {
  const agentId = '5bd368c5-164f-48e4-99c7-f7faf8a1b3e2';
  const target = () => ({
    id: 't1',
    clientId: 'c1',
    agentId,
    syncStatus: 'synced',
    desiredRevision: 'old',
    appliedRevision: 'old',
    lastError: null,
  });

  function build(options: { payloadError?: unknown; syncResult?: unknown; syncError?: unknown }) {
    const targetsRepo = {
      listSynced: jest.fn().mockResolvedValue([target()]),
      findById: jest.fn().mockResolvedValue({ ...target(), syncStatus: 'pending', desiredRevision: 'new' }),
      save: jest.fn(async (value: unknown) => value),
      delete: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    const effectiveConfigSync = {
      buildEffectivePayload: options.payloadError
        ? jest.fn().mockRejectedValue(options.payloadError)
        : jest.fn().mockResolvedValue({ effective: {}, secrets: {}, platformPolicy: undefined }),
      syncAgent: options.syncError
        ? jest.fn().mockRejectedValue(options.syncError)
        : jest.fn().mockResolvedValue(options.syncResult ?? { ok: true }),
    };
    const service = new OpencodeConfigSyncTargetsService(
      targetsRepo as never,
      effectiveConfigSync as never,
      {} as never,
      {} as never,
      { publishEgressPolicy: jest.fn(), publishAgentConfigSyncFailed: jest.fn() } as never,
    );

    return { service, targetsRepo };
  }

  it('prunes a reconciled target whose agent no longer exists on the manager', async () => {
    const { service, targetsRepo } = build({
      payloadError: new NotFoundException(`Agent with ID '${agentId}' not found`),
    });

    await expect(service.reconcileOutdatedSyncedTargets(5)).resolves.toEqual([]);
    expect(targetsRepo.delete).toHaveBeenCalledWith({ id: 't1' });
  });

  it('keeps targets on other errors (manager down, older manager without the route)', async () => {
    for (const payloadError of [new Error('connect ECONNREFUSED'), new NotFoundException('Cannot GET /api/x')]) {
      const { service, targetsRepo } = build({ payloadError });

      await service.reconcileOutdatedSyncedTargets(5);
      expect(targetsRepo.delete).not.toHaveBeenCalled();
    }
  });

  it('prunes on sync when the manager reports the agent missing (thrown or as a result)', async () => {
    const thrown = build({ syncError: new NotFoundException(`Agent with ID '${agentId}' not found`) });
    const returned = build({ syncResult: { ok: false, error: `Agent with ID '${agentId}' not found` } });

    await thrown.service.syncTargetById('t1');
    await returned.service.syncTargetById('t1');

    expect(thrown.targetsRepo.delete).toHaveBeenCalledWith({ id: 't1' });
    expect(returned.targetsRepo.delete).toHaveBeenCalledWith({ id: 't1' });
    expect(returned.targetsRepo.save).not.toHaveBeenCalled();
  });

  it('removes the target of a deleted agent', async () => {
    const { service, targetsRepo } = build({});

    await service.removeAgentTarget('c1', agentId);
    expect(targetsRepo.delete).toHaveBeenCalledWith({ clientId: 'c1', agentId });
  });
});

describe('OpencodeConfigSyncTargetsService marking', () => {
  const clientId = 'c1';

  function build(agentIds: string[]) {
    const rows = new Map<string, Record<string, unknown>>();
    const targets = {
      findByAgentId: jest.fn(async (agentId: string) => rows.get(agentId) ?? null),
      findById: jest.fn(async (id: string) => [...rows.values()].find((row) => row['id'] === id) ?? null),
      listPendingIds: jest.fn(async () => [...rows.values()].map((row) => row['id'])),
      create: jest.fn((row: Record<string, unknown>) => ({ ...row, id: `target-${row['agentId']}` })),
      save: jest.fn(async (row: Record<string, unknown>) => {
        rows.set(String(row['agentId']), row);

        return row;
      }),
    };
    const sync = {
      buildEffectivePayload: jest.fn(async () => ({ effective: {}, secrets: {}, platformPolicy: undefined })),
      syncAgent: jest.fn(async () => ({ ok: true })),
    };
    const environments = {
      getClientAgents: jest.fn(async (_clientId: string, limit = 0, offset = 0) =>
        agentIds.slice(offset, offset + limit).map((id) => ({ id })),
      ),
    };
    const service = new OpencodeConfigSyncTargetsService(
      targets as never,
      sync as never,
      { findAllIds: jest.fn(async () => [clientId]) },
      environments,
      {} as never,
    );

    return { service, sync, environments, targets };
  }

  it('sends the configuration of one environment right away', async () => {
    const { service, sync } = build([]);

    await expect(service.getSummaryForAgent('a1')).resolves.toBeNull();
    await expect(service.markAndProcessAgent(clientId, 'a1')).resolves.toMatchObject({
      syncStatus: 'synced',
      lastError: null,
    });
    expect(sync.syncAgent).toHaveBeenCalledWith(clientId, 'a1');
  });

  it('marks the environments of all workspaces page by page, and goes on after an error', async () => {
    const { service, sync, environments } = build(Array.from({ length: 150 }, (_, index) => `a${index}`));

    sync.buildEffectivePayload.mockRejectedValueOnce(new Error('not reachable'));

    await expect(service.markAllPending()).resolves.toBe(149);
    expect(environments.getClientAgents.mock.calls).toEqual([
      [clientId, 100, 0],
      [clientId, 100, 100],
    ]);
  });

  it('sends a first part after a change for one or all workspaces', async () => {
    const { service, sync, targets } = build(['a1', 'a2']);

    await service.markAndProcessClient(clientId);
    expect(targets.listPendingIds).toHaveBeenCalledWith(200, clientId);
    await service.markAndProcessAll();
    expect(targets.listPendingIds).toHaveBeenLastCalledWith(50);
    expect(sync.syncAgent).toHaveBeenCalledTimes(4);
  });
});
