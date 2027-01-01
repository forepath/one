// Test helper outside the spec files: the library build only knows the Node types.
/// <reference types="jest" />
import { NetworkManagerIpsService } from '../../services/network-manager-ips.service';
import { NetworkManagerPresetApplyService } from '../../services/network-manager-preset-apply.service';
import { NetworkManagerPresetRolloutService } from '../../services/network-manager-preset-rollout.service';
import { NetworkManagerPresetsService } from '../../services/network-manager-presets.service';
import { NetworkManagerService } from '../../services/network-manager.service';
import { defaultIpsConfig } from '../network-ips-config.utils';
import { NETWORK_IPS_DETECT_SCRIPT, parseIpsHash } from '../network-ips-scripts.utils';
import { parseNetworkHostState } from '../network-manager-overview.utils';
import type { NetworkChangeFile } from '../network-manager-scripts.utils';

import { detectOutput } from './network-detect.fixtures';

export type Row = Record<string, any>;

let ids = 0;

/** Valid v4 UUIDs in a readable order. */
export const uuid = () => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`;

/** Services with in-memory repositories and a recording host: item-1 (user-1), item-2 (user-1), item-3 (user-2). */
export function createNetworkHarness() {
  const store = {
    rules: [] as Row[],
    presets: [] as Row[],
    assignments: [] as Row[],
    rollouts: [] as Row[],
    ips: [] as Row[],
    changes: [] as Row[],
    samples: [] as Row[],
  };
  const now = () => new Date();
  const items = [
    { id: 'item-1', subscriptionId: 'sub-1', displayName: 'Shop' },
    { id: 'item-2', subscriptionId: 'sub-2', displayName: 'Mail' },
    { id: 'item-3', subscriptionId: 'sub-3', displayName: 'Foreign' },
  ].map(
    (item): Row => ({
      ...item,
      sshPrivateKey: 'KEY',
      providerReference: 'srv',
      provisioningStatus: 'active',
      suspendedAt: null,
      serverInfoSnapshot: { publicIp: '203.0.113.10' },
      subscription: { number: item.subscriptionId },
    }),
  );
  const users: Record<string, string> = { 'sub-1': 'user-1', 'sub-2': 'user-1', 'sub-3': 'user-2' };
  const addonDefaults: Record<string, string> = {};
  /** What the host reports; `ipsState` follows the applied files. */
  const hostState = {
    detect: detectOutput({ ufwn: 'Status: active', ufwadded: '' }),
    ips: { hash: null as string | null, active: false, blocked: '', epoch: '1', source: '198.51.100.7', failed: 0 },
  };
  const applied: { itemId: string; files: readonly NetworkChangeFile[]; apply: string; rollback: string }[] = [];
  const scripts: string[] = [];
  const outcomes: { outcome: string; error?: string }[] = [];
  const ipsOutput = () =>
    [
      '@@installed\nyes\n@@own\nyes\n@@version\n1.1.0',
      `@@active\n${hostState.ips.active ? 'yes' : 'no'}\n@@epoch\n${hostState.ips.epoch}`,
      `@@hash\n${hostState.ips.hash ? `# decabill-hash ${hostState.ips.hash}` : ''}`,
      `@@table\n${hostState.ips.active ? 'yes' : 'no'}\n@@source\n${hostState.ips.source}\n@@sources`,
      '@@jails\nsshd, decabill-sshd, decabill-manual',
      '@@services\nsshd yes -\nrecidive yes /var/log/fail2ban.log\nnginx-auth no -\n@@offset\n+0100',
      `@@blocked\n${hostState.ips.blocked}`,
      '@@end',
    ].join('\n');
  const host = {
    isToolingBusy: jest.fn().mockReturnValue(false),
    assertReachable: jest.fn().mockResolvedValue(undefined),
    detect: jest.fn(async () => parseNetworkHostState(hostState.detect)),
    tryBeginChange: jest.fn().mockReturnValue(true),
    endChange: jest.fn(),
    applyWithConfirmation: jest.fn(async (item: Row, change: Row) => {
      const outcome = outcomes.shift() ?? { outcome: 'applied' };

      applied.push({
        itemId: item['id'],
        files: change['files'],
        apply: change['apply'],
        rollback: change['rollback'],
      });

      const jail = (change['files'] as NetworkChangeFile[]).find((file) => file.path.endsWith('decabill.local'));

      if (jail && outcome.outcome === 'applied') {
        hostState.ips.hash = parseIpsHash(jail.content ?? '');
        hostState.ips.active = true;
      }

      return outcome;
    }),
    applyDirect: jest.fn().mockResolvedValue({ outcome: 'applied' }),
    cleanupMarkers: jest.fn().mockResolvedValue(undefined),
    recoverStaleChanges: jest.fn().mockResolvedValue([]),
    startTooling: jest.fn(),
    run: jest.fn(async (_item: Row, script: string) => {
      if (script === NETWORK_IPS_DETECT_SCRIPT) return { code: 0, stdout: ipsOutput(), stderr: '' };

      scripts.push(script);

      return {
        code: 0,
        stdout: ['DECABILL_IPS_READY', 'DECABILL_IPS_REMOVED', 'DECABILL_IPS_OK'].join('\n'),
        stderr: '',
      };
    }),
  };
  const byItem = (rows: Row[], itemId: string) => rows.filter((row) => row['itemId'] === itemId);
  const remove = (key: keyof typeof store, match: (row: Row) => boolean) => {
    store[key] = store[key].filter((row) => !match(row));
  };
  const rules = {
    findByItemId: jest.fn(async (itemId: string) => [...byItem(store.rules, itemId)]),
    findByIdAndItemId: jest.fn(
      async (id: string, itemId: string) => byItem(store.rules, itemId).find((row) => row['id'] === id) ?? null,
    ),
    build: jest.fn((params: Row) => ({
      isProtected: false,
      ownerModule: null,
      ownerRef: null,
      presetAssignmentId: null,
      presetRuleId: null,
      ...params,
      id: params['id'] ?? uuid(),
    })),
    saveMany: jest.fn(async (rows: Row[]) => void store.rules.push(...rows)),
    saveInOrder: jest.fn(async (rows: Row[]) => void store.rules.push(...rows)),
    setPreset: jest.fn(async (id: string, preset: Row | null) => {
      const row = store.rules.find((candidate) => candidate['id'] === id);

      if (row) {
        row['presetAssignmentId'] = preset?.['assignmentId'] ?? null;
        row['presetRuleId'] = preset?.['ruleId'] ?? null;
      }
    }),
    deleteById: jest.fn(async (id: string) => remove('rules', (row) => row['id'] === id)),
    deleteByIds: jest.fn(async (list: string[]) => remove('rules', (row) => list.includes(row['id']))),
    deleteBySubscriptionId: jest.fn(async (id: string) => remove('rules', (row) => row['subscriptionId'] === id)),
  };
  const presets = {
    findById: jest.fn(async (id: string) => {
      const row = store.presets.find((candidate) => candidate['id'] === id);

      return row ? { ...row } : null;
    }),
    findAll: jest.fn(async (kind: string) => store.presets.filter((row) => row['kind'] === kind)),
    findUsable: jest.fn(async (kind: string, userId: string | null) =>
      store.presets.filter((row) => row['kind'] === kind && (row['userId'] === null || row['userId'] === userId)),
    ),
    findRunning: jest.fn(async () => store.presets.filter((row) => row['rolloutState'] === 'running')),
    countByUser: jest.fn(async () => 0),
    create: jest.fn(async (params: Row) => {
      const row = { ...params, id: uuid(), version: 1, rolloutState: 'idle', createdAt: now(), updatedAt: now() };

      store.presets.push(row);

      return row;
    }),
    update: jest.fn(async (preset: Row, changes: Row) => {
      const row = store.presets.find((candidate) => candidate['id'] === preset['id']);

      if (!row || row['version'] !== preset['version']) return false;

      Object.assign(row, changes, changes['spec'] ? { version: row['version'] + 1 } : {});

      return true;
    }),
    setRolloutState: jest.fn(async (id: string, rolloutState: string) => {
      Object.assign(store.presets.find((row) => row['id'] === id) ?? {}, { rolloutState });
    }),
    claimRollout: jest.fn(async (id: string) => {
      const row = store.presets.find((candidate) => candidate['id'] === id);

      if (row?.['rolloutState'] !== 'running' || (row['lease'] ?? 0) > Date.now()) return null;

      return (row['lease'] = new Date(Date.now() + 300_000));
    }),
    finishRollout: jest.fn(async (id: string) => {
      const waiting = store.assignments.some(
        (row) => row['presetId'] === id && row['state'] === 'pending' && !row['rolloutHeld'],
      );

      if (!waiting) Object.assign(store.presets.find((row) => row['id'] === id) ?? {}, { rolloutState: 'idle' });
    }),
    extendRollout: jest.fn(async (id: string, held: Date): Promise<Date | null> => {
      const row = store.presets.find((candidate) => candidate['id'] === id);

      return row?.['lease'] === held ? (row['lease'] = new Date(Date.now() + 300_000)) : null;
    }),
    releaseRollout: jest.fn(async (id: string, held: Date) => {
      const row = store.presets.find((candidate) => candidate['id'] === id);

      if (row?.['lease'] === held) row['lease'] = null;
    }),
    delete: jest.fn(async (id: string) => remove('presets', (row) => row['id'] === id)),
  };
  const rollouts = {
    findByPresetId: jest.fn(async (presetId: string) => store.rollouts.filter((row) => row['presetId'] === presetId)),
    findOne: jest.fn(
      async (presetId: string, ownerUserId: string) =>
        store.rollouts.find((row) => row['presetId'] === presetId && row['ownerUserId'] === ownerUserId) ?? null,
    ),
    save: jest.fn(async (presetId: string, ownerUserId: string, changes: Row) => {
      const row = await rollouts.findOne(presetId, ownerUserId);

      if (row) Object.assign(row, changes);
      else store.rollouts.push({ presetId, ownerUserId, ...changes });
    }),
  };
  const dropAssignments = (match: (row: Row) => boolean) => {
    const gone = store.assignments.filter(match).map((row) => row['id']);

    remove('assignments', match);
    // ON DELETE SET NULL of the rules.
    store.rules
      .filter((row) => gone.includes(row['presetAssignmentId']))
      .forEach((row) => (row['presetAssignmentId'] = null));
  };
  const assignments = {
    findByIdAndItemId: jest.fn(async (id: string, itemId: string) => {
      const row = byItem(store.assignments, itemId).find((candidate) => candidate['id'] === id);

      return row ? { ...row } : null;
    }),
    findByItemId: jest.fn(async (itemId: string, kind?: string) =>
      byItem(store.assignments, itemId)
        .filter((row) => !kind || row['kind'] === kind)
        .map((row) => ({ ...row })),
    ),
    findByPresetIds: jest.fn(async (list: string[]) =>
      store.assignments.filter((row) => list.includes(row['presetId'])).map((row) => ({ ...row })),
    ),
    create: jest.fn(async (params: Row) => {
      const row = {
        ...params,
        id: uuid(),
        overrides: {},
        issues: [],
        state: 'pending',
        busyRounds: 0,
        busyAt: null,
        appliedVersion: null,
        appliedSpec: null,
        error: null,
        appliedAt: null,
      };

      store.assignments.push(row);

      return { ...row };
    }),
    update: jest.fn(async (id: string, changes: Row) => {
      const row = store.assignments.find((candidate) => candidate['id'] === id);

      Object.assign(row ?? {}, changes, changes['state'] ? { rolloutHeld: false, busyRounds: 0, busyAt: null } : {});

      return !!row;
    }),
    holdPending: jest.fn(async (presetId: string, ownerUserId: string) => {
      store.assignments
        .filter(
          (row) => row['presetId'] === presetId && row['ownerUserId'] === ownerUserId && row['state'] === 'pending',
        )
        .forEach((row) => (row['rolloutHeld'] = true));
    }),
    setStates: jest.fn(async (list: string[], state: string) => {
      store.assignments
        .filter((row) => list.includes(row['id']))
        .forEach((row) => Object.assign(row, { state, error: null, rolloutHeld: false, busyRounds: 0, busyAt: null }));
    }),
    delete: jest.fn(async (id: string) => dropAssignments((row) => row['id'] === id)),
    deleteBySubscriptionId: jest.fn(async (id: string) => dropAssignments((row) => row['subscriptionId'] === id)),
  };
  const ipsRepository = {
    findByItemId: jest.fn(async (itemId: string) => {
      const row = byItem(store.ips, itemId)[0];

      return row ? { ...row } : null;
    }),
    ensure: jest.fn(async (itemId: string, subscriptionId: string) => {
      if (!byItem(store.ips, itemId)[0]) {
        store.ips.push({
          itemId,
          subscriptionId,
          status: 'off',
          statusChangedAt: now(),
          error: null,
          config: defaultIpsConfig(),
          counters: null,
        });
      }

      return { ...byItem(store.ips, itemId)[0] };
    }),
    beginRun: jest.fn(async (itemId: string, from: string[], status: string) => {
      const row = byItem(store.ips, itemId)[0];

      if (!row || !from.includes(row['status'])) return null;

      Object.assign(row, { status, error: null, statusChangedAt: now(), heartbeatAt: now(), runId: uuid() });

      if (status === 'installing') row['removalRequestedAt'] = null;

      return row['runId'];
    }),
    requestRemoval: jest.fn(async (itemId: string) => {
      const row = byItem(store.ips, itemId)[0];

      if (!row || row['status'] === 'off') return false;

      row['removalRequestedAt'] = now();

      return true;
    }),
    findRemovalRequested: jest.fn(async () => store.ips.filter((row) => row['removalRequestedAt'])),
    clearRemoval: jest.fn(async (itemId: string) => {
      Object.assign(byItem(store.ips, itemId)[0] ?? {}, { removalRequestedAt: null });
    }),
    beat: jest.fn(async (itemId: string, runId: string) => {
      const row = byItem(store.ips, itemId)[0];

      if (row?.['runId'] !== runId) return false;

      row['heartbeatAt'] = now();

      return true;
    }),
    finishRun: jest.fn(async (itemId: string, runId: string, status: string, error: string | null = null) => {
      const row = byItem(store.ips, itemId)[0];

      if (row?.['runId'] !== runId) return false;

      Object.assign(row, { status, error, statusChangedAt: now(), heartbeatAt: null, runId: null });

      return true;
    }),
    expireRun: jest.fn(async (itemId: string, before: Date, error: string) => {
      const row = byItem(store.ips, itemId)[0];

      if (!row?.['runId'] || row['heartbeatAt'] >= before) return false;

      Object.assign(row, { status: 'failed', error, statusChangedAt: now(), heartbeatAt: null, runId: null });

      return true;
    }),
    saveConfig: jest.fn(async (itemId: string, config: unknown) => {
      Object.assign(byItem(store.ips, itemId)[0] ?? {}, { config });
    }),
    saveCounters: jest.fn(async (itemId: string, counters: unknown) => {
      Object.assign(byItem(store.ips, itemId)[0] ?? {}, { counters });
    }),
    deleteBySubscriptionId: jest.fn(async (id: string) => remove('ips', (row) => row['subscriptionId'] === id)),
  };
  const samples = {
    insertMany: jest.fn(async (rows: Row[]) => void store.samples.push(...rows)),
    findInWindow: jest.fn(async () => store.samples),
  };
  const subscriptions = {
    findByIdOrThrow: jest.fn(async (id: string) => ({ id, userId: users[id], planId: 'plan-1', status: 'active' })),
  };
  const subscriptionItems = {
    findByIdAndSubscriptionId: jest.fn(
      async (id: string, subscriptionId: string) =>
        items.find((item) => item['id'] === id && item['subscriptionId'] === subscriptionId) ?? null,
    ),
    findByIdWithRelations: jest.fn(async (id: string) => items.find((item) => item['id'] === id) ?? null),
    findLiveProvisionedWithActiveModule: jest.fn(async (userId: string) =>
      items.filter((item) => users[item['subscriptionId']] === userId),
    ),
  };
  const subscriptionAddons = {
    findActiveBySubscriptionId: jest.fn(
      async (): Promise<Row[]> => [
        {
          id: 'row-1',
          status: 'active',
          addon: { implementationType: 'module', moduleKey: 'network-manager', configDefaultValues: addonDefaults },
        },
      ],
    ),
  };
  const publisher = { publish: jest.fn() };
  const auditLog = { log: jest.fn().mockResolvedValue(undefined) };
  const notices: Row[] = [];
  const sink = {
    forModule: jest.fn((_key: string, target: Row) =>
      Object.assign((notice: Row) => void notices.push({ ...notice, ...target }), {
        resolve: (resolution: Row) => void notices.push({ resolved: resolution['code'], ...target }),
      }),
    ),
  };
  const offering = { assertAvailable: jest.fn().mockResolvedValue(undefined) };
  const changes = {
    create: jest.fn(async (params: Row) => {
      const row = { ...params, id: uuid() };

      store.changes.push(row);

      return row;
    }),
    transitionStatus: jest.fn().mockResolvedValue(true),
    findOpenByItemId: jest.fn().mockResolvedValue([]),
    findByIdsAndItemId: jest.fn().mockResolvedValue([]),
    findRecentByItemId: jest.fn(async (): Promise<Row[]> => []),
    deleteBySubscriptionId: jest.fn(),
  };
  const network = new NetworkManagerService(
    subscriptions as never,
    subscriptionItems as never,
    subscriptionAddons as never,
    {} as never,
    { has: () => true, get: () => undefined } as never,
    publisher as never,
    auditLog as never,
    host as never,
    rules as never,
    {
      findByItemId: jest.fn().mockResolvedValue([]),
      saveMany: jest.fn(),
      deleteByIds: jest.fn(),
      deleteBySubscriptionId: jest.fn(),
    } as never,
    changes as never,
    { upsertSummary: jest.fn(), deleteBySubscriptionId: jest.fn() } as never,
    assignments as never,
    presets as never,
    ipsRepository as never,
  );
  const ips = new NetworkManagerIpsService(
    network,
    host as never,
    ipsRepository as never,
    assignments as never,
    presets as never,
    subscriptionItems as never,
    subscriptionAddons as never,
    samples as never,
    sink as never,
  );
  const applyService = new NetworkManagerPresetApplyService(
    network,
    ips,
    rules as never,
    presets as never,
    assignments as never,
  );
  const rollout = new NetworkManagerPresetRolloutService(
    network,
    applyService,
    presets as never,
    assignments as never,
    rollouts as never,
    sink as never,
  );
  // Tests run the rollout themselves instead of waiting for the background.
  const trigger = jest.spyOn(rollout, 'trigger').mockImplementation(() => undefined);
  const presetsService = new NetworkManagerPresetsService(
    network,
    ips,
    applyService,
    rollout,
    presets as never,
    assignments as never,
    rollouts as never,
    subscriptionItems as never,
    subscriptionAddons as never,
    offering as never,
    auditLog as never,
  );

  return {
    store,
    items,
    host,
    hostState,
    applied,
    scripts,
    outcomes,
    notices,
    addonDefaults,
    subscriptionAddons,
    offering,
    auditLog,
    publisher,
    network,
    ips,
    rollout,
    trigger,
    applyService,
    changes,
    ipsRepository,
    presetsRepository: presets,
    presets: presetsService,
  };
}

/** Lets background work started without waiting finish. */
export async function settle(): Promise<void> {
  for (let i = 0; i < 20; i += 1) await new Promise((resolve) => setImmediate(resolve));
}
