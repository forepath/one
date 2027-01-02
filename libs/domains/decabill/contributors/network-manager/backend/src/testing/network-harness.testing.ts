// Test helper outside the spec files: the library build only knows the Node types.
/// <reference types="jest" />
import type { NetworkChangeFile } from '@decabill/network-manager-api';

import { NETWORK_IPS_DETECT_SCRIPT } from '../constants/network-ips-scripts.constants';
import { parseNetworkHostState } from '../utils/detect/host-state.utils';
import { parseIpsHash } from '../utils/ips/ips-files.utils';

import { detectOutput } from './network-detect.testing';
import {
  type ContributedExtension,
  createNetworkServices,
  type Mocks,
  type NetworkServices,
} from './network-services.testing';
import { createNetworkTables, type NetworkTableRows, type Row, uuid } from './network-tables.testing';

export interface NetworkHarness extends Omit<NetworkServices, 'host'> {
  store: NetworkTableRows;
  items: Row[];
  /** What the host reports; `ips` follows the applied files. */
  hostState: { detect: string; ips: Row };
  applied: { itemId: string; files: readonly NetworkChangeFile[]; apply: string; rollback: string }[];
  scripts: string[];
  outcomes: { outcome: string; error?: string }[];
  notices: Row[];
  addonDefaults: Record<string, string>;
  extensions: ContributedExtension[];
  trigger: jest.SpyInstance;
  ipsRepository: Mocks<
    | 'findByItemId'
    | 'ensure'
    | 'beginRun'
    | 'requestRemoval'
    | 'listRemovalRequested'
    | 'clearRemoval'
    | 'beat'
    | 'finishRun'
    | 'expireRun'
    | 'saveConfig'
    | 'saveCounters'
    | 'deleteBySubscriptionId'
  >;
  presetsRepository: Mocks<
    | 'findById'
    | 'listAll'
    | 'listUsable'
    | 'listRunning'
    | 'countByUser'
    | 'create'
    | 'update'
    | 'setRolloutState'
    | 'claimRollout'
    | 'finishRollout'
    | 'extendRollout'
    | 'releaseRollout'
    | 'delete'
  >;
  changesRepository: Mocks<
    | 'create'
    | 'transitionStatus'
    | 'listOpenByItemId'
    | 'listByIdsAndItemId'
    | 'listRecentByItemId'
    | 'deleteBySubscriptionId'
  >;
  subscriptionAddons: Mocks<'findActiveBySubscriptionId'>;
  offering: Mocks<'assertAvailable'>;
  auditLog: Mocks<'log'>;
  publisher: Mocks<'publish'>;
  host: Mocks<
    | 'isToolingBusy'
    | 'assertReachable'
    | 'detect'
    | 'tryBeginChange'
    | 'endChange'
    | 'applyWithConfirmation'
    | 'applyDirect'
    | 'cleanupMarkers'
    | 'recoverStaleChanges'
    | 'startTooling'
    | 'run'
  > & { getAgentPort: () => number };
}

/** Services with in-memory repositories and a recording host: item-1 (user-1), item-2 (user-1), item-3 (user-2). */
export function createNetworkHarness(): NetworkHarness {
  const store: NetworkTableRows = {
    rules: [],
    presets: [],
    assignments: [],
    rollouts: [],
    ips: [],
    changes: [],
    samples: [],
  };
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
  const ipsOutput = (): string =>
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
    getAgentPort: () => 17443,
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
  const { rules, presets, rollouts, assignments, ipsRepository } = createNetworkTables(store);
  const samples = {
    addSamples: jest.fn(async (target: Row, rows: Row[]) => {
      store.samples.push(...rows.map((row) => ({ ...row, ...target })));
    }),
    findCharts: jest.fn(async () => (store.samples.length > 0 ? [{ key: 'stored' }] : null)),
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
    listOpenByItemId: jest.fn().mockResolvedValue([]),
    listByIdsAndItemId: jest.fn().mockResolvedValue([]),
    listRecentByItemId: jest.fn(async (): Promise<Row[]> => []),
    deleteBySubscriptionId: jest.fn(),
  };
  const extensions: ContributedExtension[] = [];
  const services = createNetworkServices({
    subscriptions,
    services: subscriptionItems,
    subscriptionAddons,
    plans: {},
    addonModules: { has: () => true, get: () => undefined },
    registrations: {
      contributions: ({ id }: { id: string }) => extensions.filter(({ point }) => point === id),
    },
    events: publisher,
    auditLog,
    offers: offering,
    notices: sink,
    metricSamples: samples,
    host,
    rulesRepository: rules,
    entriesRepository: {
      listByItemId: jest.fn().mockResolvedValue([]),
      saveMany: jest.fn(),
      deleteByIds: jest.fn(),
      deleteBySubscriptionId: jest.fn(),
    },
    changesRepository: changes,
    summariesRepository: { upsertSummary: jest.fn(), deleteBySubscriptionId: jest.fn() },
    assignmentsRepository: assignments,
    presetsRepository: presets,
    rolloutsRepository: rollouts,
    ipsRepository,
  });
  // Tests run the rollout themselves instead of waiting for the background.
  const trigger = jest.spyOn(services.rollout, 'trigger').mockImplementation(() => undefined);

  return {
    store,
    items,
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
    extensions,
    trigger,
    changesRepository: changes,
    ipsRepository,
    presetsRepository: presets,
    ...services,
    host,
  };
}

/** Lets background work started without waiting finish. */
export async function settle(): Promise<void> {
  for (let i = 0; i < 20; i += 1) await new Promise((resolve) => setImmediate(resolve));
}
