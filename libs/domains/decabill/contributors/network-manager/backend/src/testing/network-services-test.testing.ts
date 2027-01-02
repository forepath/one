/// <reference types="jest" />
import { NETWORK_INTERFACE_OWNERS, type NetworkFirewallRuleSpec } from '@decabill/network-manager-api';

import { parseNetworkHostState } from '../utils/detect/host-state.utils';

import { CHANGE_ID, detectOutput } from './network-detect.testing';
import {
  type ContributedExtension,
  createNetworkServices,
  type Mocks,
  type NetworkServices,
} from './network-services.testing';

export const customer = { userId: 'user-1' };
export const admin = { asAdmin: true, actorUserId: 'admin-1' };
export const HTTPS: NetworkFirewallRuleSpec = {
  action: 'allow',
  protocol: 'tcp',
  portFrom: 443,
  portTo: 443,
  source: null,
  family: 'both',
  comment: '',
};

/** The active Network add-on of a service. */
export function moduleRow(defaults: Record<string, string> = {}): Record<'addon' | 'status', unknown> {
  return {
    status: 'active',
    addon: {
      id: 'addon-1',
      key: 'network-manager',
      name: 'Network',
      moduleKey: 'network-manager',
      implementationType: 'module',
      configDefaultValues: defaults,
    },
  };
}

export interface NetworkServicesTest extends Omit<NetworkServices, 'host'> {
  subscriptions: Mocks<'findByIdOrThrow'>;
  subscriptionItems: Mocks<'findByIdAndSubscriptionId'>;
  subscriptionAddons: Mocks<'findActiveBySubscriptionId'>;
  plans: Mocks<'findByIdOrThrow'>;
  addonModules: Mocks<'has' | 'get'>;
  events: Mocks<'publish'>;
  auditLog: Mocks<'log'>;
  rulesRepository: Mocks<
    | 'listByItemId'
    | 'findByIdAndItemId'
    | 'build'
    | 'saveMany'
    | 'deleteById'
    | 'deleteByIds'
    | 'deleteBySubscriptionId'
    | 'listByItemIdAndOwner'
    | 'deleteByItemIdAndOwner'
  >;
  entriesRepository: Mocks<
    | 'listByItemId'
    | 'findByIdAndItemId'
    | 'build'
    | 'save'
    | 'saveMany'
    | 'deleteById'
    | 'deleteByIds'
    | 'deleteBySubscriptionId'
    | 'listByItemIdAndOwner'
    | 'deleteByItemIdAndOwner'
  >;
  changesRepository: Mocks<
    | 'create'
    | 'transitionStatus'
    | 'listRecentByItemId'
    | 'listOpenByItemId'
    | 'listByIdsAndItemId'
    | 'deleteBySubscriptionId'
  >;
  summariesRepository: Mocks<'findByItemId' | 'upsertSummary' | 'deleteBySubscriptionId'>;
  assignmentsRepository: Mocks<'listByItemId' | 'update' | 'deleteBySubscriptionId'>;
  presetsRepository: Mocks<'findById'>;
  host: Mocks<
    | 'isToolingBusy'
    | 'assertReachable'
    | 'detect'
    | 'tryBeginChange'
    | 'endChange'
    | 'applyWithConfirmation'
    | 'applyDirect'
    | 'cleanupMarkers'
    | 'startTooling'
    | 'runTooling'
    | 'recoverStaleChanges'
    | 'toolingRunKind'
    | 'toolingFailure'
  > & { getAgentPort: () => number };
  extensions: ContributedExtension[];
  addInterfaceOwner: (prefix: string, module: string, label: string) => void;
  /** One service with the add-on and ufw. For `beforeEach`. */
  reset: () => void;
}

/** All services on top of a server that answers as told. `reset` puts the answers back. */
export function createServicesTest(): NetworkServicesTest {
  const subscriptions = { findByIdOrThrow: jest.fn() };
  const subscriptionItems = { findByIdAndSubscriptionId: jest.fn() };
  const subscriptionAddons = { findActiveBySubscriptionId: jest.fn() };
  const plans = { findByIdOrThrow: jest.fn().mockResolvedValue({ id: 'plan-1', name: 'Plan' }) };
  const addonModules = {
    has: jest.fn().mockReturnValue(true),
    get: jest.fn((key: string) => (key === 'interconnect' ? { displayName: 'Interconnect' } : undefined)),
  };
  const events = { publish: jest.fn() };
  const auditLog = { log: jest.fn().mockResolvedValue(undefined) };
  const host = {
    isToolingBusy: jest.fn().mockReturnValue(false),
    assertReachable: jest.fn().mockResolvedValue(undefined),
    detect: jest.fn(),
    tryBeginChange: jest.fn().mockReturnValue(true),
    endChange: jest.fn(),
    applyWithConfirmation: jest.fn(),
    applyDirect: jest.fn(),
    cleanupMarkers: jest.fn().mockResolvedValue(undefined),
    startTooling: jest.fn().mockReturnValue(true),
    runTooling: jest.fn().mockResolvedValue(undefined),
    getAgentPort: () => 17443,
    recoverStaleChanges: jest.fn().mockResolvedValue([]),
    toolingRunKind: jest.fn().mockReturnValue(null),
    toolingFailure: jest.fn().mockReturnValue(null),
  };
  let idCounter = 0;
  const rulesRepository = {
    listByItemId: jest.fn(),
    findByIdAndItemId: jest.fn(),
    build: jest.fn((params: Record<string, unknown>) => ({ id: params['id'] ?? `rule-${++idCounter}`, ...params })),
    saveMany: jest.fn().mockResolvedValue(undefined),
    deleteById: jest.fn().mockResolvedValue(undefined),
    deleteByIds: jest.fn().mockResolvedValue(undefined),
    deleteBySubscriptionId: jest.fn().mockResolvedValue(undefined),
    listByItemIdAndOwner: jest.fn().mockResolvedValue([]),
    deleteByItemIdAndOwner: jest.fn().mockResolvedValue(undefined),
  };
  const entriesRepository = {
    listByItemId: jest.fn().mockResolvedValue([]),
    findByIdAndItemId: jest.fn(),
    build: jest.fn((params: Record<string, unknown>) => ({ id: `entry-${++idCounter}`, ...params })),
    save: jest.fn().mockResolvedValue(undefined),
    saveMany: jest.fn().mockResolvedValue(undefined),
    deleteById: jest.fn().mockResolvedValue(undefined),
    deleteByIds: jest.fn().mockResolvedValue(undefined),
    deleteBySubscriptionId: jest.fn().mockResolvedValue(undefined),
    listByItemIdAndOwner: jest.fn().mockResolvedValue([]),
    deleteByItemIdAndOwner: jest.fn().mockResolvedValue(undefined),
  };
  const changesRepository = {
    create: jest.fn().mockResolvedValue({ id: CHANGE_ID }),
    transitionStatus: jest.fn().mockResolvedValue(true),
    listRecentByItemId: jest.fn().mockResolvedValue([]),
    listOpenByItemId: jest.fn().mockResolvedValue([]),
    listByIdsAndItemId: jest.fn().mockResolvedValue([]),
    deleteBySubscriptionId: jest.fn().mockResolvedValue(undefined),
  };
  const summariesRepository = {
    findByItemId: jest.fn().mockResolvedValue(null),
    upsertSummary: jest.fn().mockResolvedValue(undefined),
    deleteBySubscriptionId: jest.fn().mockResolvedValue(undefined),
  };
  const assignmentsRepository = {
    listByItemId: jest.fn().mockResolvedValue([]),
    update: jest.fn().mockResolvedValue(true),
    deleteBySubscriptionId: jest.fn().mockResolvedValue(undefined),
  };
  const presetsRepository = { findById: jest.fn().mockResolvedValue(null) };
  const extensions: ContributedExtension[] = [];
  const services = createNetworkServices({
    subscriptions,
    services: subscriptionItems,
    subscriptionAddons,
    plans,
    addonModules,
    registrations: {
      contributions: ({ id }: { id: string }) => extensions.filter(({ point }) => point === id),
    },
    events,
    auditLog,
    host,
    rulesRepository,
    entriesRepository,
    changesRepository,
    summariesRepository,
    assignmentsRepository,
    presetsRepository,
    ipsRepository: { findByItemId: jest.fn().mockResolvedValue(null) },
  });
  const reset = (): void => {
    jest.clearAllMocks();
    extensions.length = 0;
    idCounter = 0;
    addonModules.has.mockReturnValue(true);
    host.tryBeginChange.mockReturnValue(true);
    host.detect.mockResolvedValue(parseNetworkHostState(detectOutput()));
    host.applyWithConfirmation.mockResolvedValue({ outcome: 'applied' });
    host.applyDirect.mockResolvedValue({ outcome: 'applied' });
    subscriptions.findByIdOrThrow.mockResolvedValue({
      id: 'sub-1',
      userId: 'user-1',
      planId: 'plan-1',
      status: 'active',
    });
    subscriptionAddons.findActiveBySubscriptionId.mockResolvedValue([moduleRow()]);
    subscriptionItems.findByIdAndSubscriptionId.mockResolvedValue({
      id: 'item-1',
      subscriptionId: 'sub-1',
      sshPrivateKey: 'KEY',
      providerReference: 'srv-1',
      provisioningStatus: 'active',
      serverInfoSnapshot: { publicIp: '203.0.113.10' },
    });
    rulesRepository.listByItemId.mockResolvedValue([]);
    entriesRepository.listByItemId.mockResolvedValue([]);
    changesRepository.create.mockResolvedValue({ id: CHANGE_ID });
    changesRepository.transitionStatus.mockResolvedValue(true);
    changesRepository.listOpenByItemId.mockResolvedValue([]);
    changesRepository.listByIdsAndItemId.mockResolvedValue([]);
    host.recoverStaleChanges.mockResolvedValue([]);
    host.toolingRunKind.mockReturnValue(null);
    host.toolingFailure.mockReturnValue(null);
    host.startTooling.mockReturnValue(true);
    summariesRepository.findByItemId.mockResolvedValue(null);
  };
  const addInterfaceOwner = (prefix: string, module: string, label: string): void => {
    extensions.push({ point: NETWORK_INTERFACE_OWNERS.id, registration: { key: module }, value: { prefix, label } });
  };

  return {
    ...services,
    subscriptions,
    subscriptionItems,
    subscriptionAddons,
    plans,
    addonModules,
    events,
    auditLog,
    rulesRepository,
    entriesRepository,
    changesRepository,
    summariesRepository,
    assignmentsRepository,
    presetsRepository,
    host,
    extensions,
    addInterfaceOwner,
    reset,
  };
}
