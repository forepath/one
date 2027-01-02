import type { SwarmStackVolume } from '@decabill/container-manager-api';

import type { SwarmVolume } from '../types/container-swarm-volumes.types';
import type {
  ServiceSwarm,
  SwarmDetail,
  SwarmNode,
  SwarmOptions,
  SwarmService,
  SwarmStack,
} from '../types/container-swarms.types';

export const SWARM_ID = 'swarm-1';

export function swarmNode(overrides: Partial<SwarmNode> = {}): SwarmNode {
  return {
    id: 'node-1',
    subscriptionId: 'sub-1',
    itemId: 'item-1',
    subscriptionNumber: 'SUB-000001',
    name: 'web-1',
    hostname: 'web-1.example.com',
    role: 'manager',
    actualRole: 'manager',
    availability: 'active',
    state: 'ready',
    reason: null,
    error: null,
    leader: true,
    taskCount: 2,
    address: '10.200.1.1',
    endsAt: null,
    joinedAt: '2026-12-31T08:00:00.000Z',
    ...overrides,
  };
}

export const STACK: SwarmStack = {
  id: 'stack-1',
  name: 'shop',
  state: 'deployed',
  error: null,
  lastDeployedAt: '2026-12-31T08:10:00.000Z',
  updatedAt: '2026-12-31T08:10:00.000Z',
  stoppedServices: [],
};

export function swarmDetail(overrides: Partial<SwarmDetail> = {}): SwarmDetail {
  return {
    id: SWARM_ID,
    name: 'production',
    description: '',
    networkId: 'net-1',
    networkName: 'backbone',
    state: 'active',
    error: null,
    nodeCount: 2,
    readyCount: 2,
    managerCount: 1,
    stackCount: 1,
    warnings: [],
    createdAt: '2026-12-31T07:00:00.000Z',
    startedAt: '2026-12-31T08:00:00.000Z',
    nodes: [
      swarmNode(),
      swarmNode({ id: 'node-2', itemId: 'item-2', name: 'web-2', role: 'worker', actualRole: 'worker', leader: false }),
    ],
    stacks: [STACK],
    addressPool: '10.77.0.0/16',
    mtu: 1370,
    sharedNetwork: 'swarm-shared',
    recommendedManagers: 1,
    ...overrides,
  };
}

export function swarmVolume(overrides: Partial<SwarmVolume> = {}): SwarmVolume {
  return {
    id: 'vol-1',
    stack: 'shop',
    key: 'db',
    kind: 'volume',
    path: null,
    directory: '/var/lib/decabill/volumes/vol-1',
    fromImage: false,
    perServer: false,
    services: ['shop_db'],
    itemId: 'item-1',
    serverName: 'web-1',
    state: 'ready',
    reason: null,
    candidates: [],
    unchecked: [],
    question: null,
    placedAt: '2026-12-31T08:10:00.000Z',
    copies: [
      {
        itemId: 'item-1',
        serverName: 'web-1',
        state: 'ready',
        seenAt: '2026-12-31T08:10:00.000Z',
        restoredAt: null,
        backupAt: null,
      },
    ],
    ...overrides,
  };
}

export function stackVolume(overrides: Partial<SwarmStackVolume> = {}): SwarmStackVolume {
  return {
    key: 'db',
    kind: 'volume',
    path: null,
    fromImage: false,
    perServer: false,
    services: ['db'],
    isNew: true,
    fixed: false,
    itemId: 'item-1',
    serverName: 'web-1',
    servers: ['item-1', 'item-2'],
    question: null,
    kept: [],
    ...overrides,
  };
}

export const SWARM_SERVICE: SwarmService = {
  id: 'svc-1',
  name: 'shop_web',
  stack: 'shop',
  image: 'nginx:alpine',
  mode: 'replicated',
  replicas: 2,
  running: 2,
  ports: [{ protocol: 'tcp', target: 80, published: 8080 }],
  limits: { cpus: null, memoryBytes: null, pids: null },
  unprotected: false,
  tasks: [
    {
      id: 'task-1',
      name: 'shop_web.1',
      node: 'web-1',
      dockerNodeId: 'dn1',
      state: 'Running',
      since: '2 hours ago',
      desiredState: 'Running',
      error: null,
    },
  ],
};

export const OPTIONS: SwarmOptions = {
  networks: [
    { id: 'net-1', name: 'backbone', ipv4Cidr: '10.200.1.0/24' },
    { id: 'net-2', name: 'lab', ipv4Cidr: '10.200.2.0/24' },
  ],
  servers: [
    {
      subscriptionId: 'sub-1',
      itemId: 'item-1',
      subscriptionNumber: 'SUB-000001',
      name: 'web-1',
      hostname: null,
      swarmId: null,
      networkIds: ['net-1'],
      missing: [],
    },
    {
      subscriptionId: 'sub-2',
      itemId: 'item-2',
      subscriptionNumber: 'SUB-000002',
      name: null,
      hostname: 'db.example.com',
      swarmId: null,
      networkIds: ['net-2'],
      missing: ['containers_missing'],
    },
    {
      subscriptionId: 'sub-3',
      itemId: 'item-3',
      subscriptionNumber: 'SUB-000003',
      name: 'taken',
      hostname: null,
      swarmId: 'other',
      networkIds: ['net-1', 'net-2'],
      missing: [],
    },
  ],
  canAddMembers: false,
};

export const SERVICE_SWARM: ServiceSwarm = { swarm: null, node: null, available: true, joinable: [] };
