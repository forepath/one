/// <reference types="jest" />
import { defaultIpsConfig } from '../utils/ips/ips-config.utils';

import type { Mocks } from './network-services.testing';

/** A row of a fake table, or the parameters of a fake method: whatever the test puts in. */
export type Row = Record<string, ReturnType<jest.Mock>>;

let ids = 0;

/** Valid v4 UUIDs in a readable order. */
export const uuid = (): string => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`;

type HarnessTable = 'assignments' | 'changes' | 'ips' | 'presets' | 'rollouts' | 'rules' | 'samples';

export type NetworkTableRows = Record<HarnessTable, Row[]>;

export interface NetworkTables {
  rules: Mocks<
    | 'listByItemId'
    | 'findByIdAndItemId'
    | 'build'
    | 'saveMany'
    | 'saveInOrder'
    | 'setPreset'
    | 'deleteById'
    | 'deleteByIds'
    | 'deleteBySubscriptionId'
  >;
  presets: Mocks<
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
  rollouts: Mocks<'listByPresetId' | 'findOne' | 'save'>;
  assignments: Mocks<
    | 'findByIdAndItemId'
    | 'listByItemId'
    | 'listByPresetIds'
    | 'create'
    | 'update'
    | 'holdPending'
    | 'setStates'
    | 'delete'
    | 'deleteBySubscriptionId'
  >;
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
}

/** Repositories in memory on top of the rows in `store`. */
export function createNetworkTables(store: NetworkTableRows): NetworkTables {
  const now = (): Date => new Date();
  const byItem = (rows: Row[], itemId: string): Row[] => rows.filter((row): boolean => row['itemId'] === itemId);
  const remove = (key: keyof typeof store, match: (row: Row) => boolean): void => {
    store[key] = store[key].filter((row) => !match(row));
  };
  const rules = {
    listByItemId: jest.fn(async (itemId: string) => [...byItem(store.rules, itemId)]),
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
    listAll: jest.fn(async (kind: string) => store.presets.filter((row) => row['kind'] === kind)),
    listUsable: jest.fn(async (kind: string, userId: string | null) =>
      store.presets.filter((row) => row['kind'] === kind && (row['userId'] === null || row['userId'] === userId)),
    ),
    listRunning: jest.fn(async () => store.presets.filter((row) => row['rolloutState'] === 'running')),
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
    listByPresetId: jest.fn(async (presetId: string) => store.rollouts.filter((row) => row['presetId'] === presetId)),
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
  const dropAssignments = (match: (row: Row) => boolean): void => {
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
    listByItemId: jest.fn(async (itemId: string, kind?: string) =>
      byItem(store.assignments, itemId)
        .filter((row) => !kind || row['kind'] === kind)
        .map((row) => ({ ...row })),
    ),
    listByPresetIds: jest.fn(async (list: string[]) =>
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
    listRemovalRequested: jest.fn(async () => store.ips.filter((row) => row['removalRequestedAt'])),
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

  return { rules, presets, rollouts, assignments, ipsRepository };
}
