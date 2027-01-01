/** Swarm API types of the Containers add-on (owned by its console module). */
import type { ContainerManagerOwner } from '../container-manager.types';

import type { SwarmStackVolumeChoice, SwarmVolume } from './container-swarm-volumes.types';

export type SwarmState =
  | 'planned'
  | 'starting'
  | 'active'
  | 'degraded'
  | 'unreachable'
  | 'recovering'
  | 'failed'
  | 'dissolving';
export type SwarmRole = 'manager' | 'worker';
export type SwarmAvailability = 'active' | 'drain';
export type SwarmNodeState = 'planned' | 'waiting' | 'joining' | 'ready' | 'leaving' | 'failed' | 'unreachable';
export type SwarmStackState = 'pending' | 'deploying' | 'deployed' | 'blocked' | 'failed' | 'removing';

export type SwarmNodeReason =
  | 'provisioning'
  | 'suspended'
  | 'containers_missing'
  | 'interconnect_missing'
  | 'waiting_for_nodes'
  | 'not_member'
  | 'member_pending'
  | 'policy_pending'
  | 'server_unreachable'
  | 'docker_missing'
  | 'foreign_swarm'
  | 'nftables_backend'
  | 'live_restore'
  | 'ports_in_use'
  | 'address_conflict'
  | 'join_failed'
  | 'leave_failed'
  | 'change_failed'
  | 'node_down'
  | 'no_majority'
  | 'recovering'
  | 'rejoin_pending'
  | 'recovery_unfinished';

export type SwarmWarning =
  | 'single_manager'
  | 'even_managers'
  | 'majority_at_risk'
  | 'majority_lost'
  | 'no_manager'
  | 'managers_rejoining'
  | 'last_manager_ending';

/** Null: no limit. */
export interface ContainerLimits {
  cpus: number | null;
  memoryBytes: number | null;
  pids: number | null;
}

export interface ComposeServiceLimits extends ContainerLimits {
  service: string;
  replicas: number;
  /** A value uses a variable: change it in the file. */
  dynamic: boolean;
}

export interface Swarm {
  id: string;
  userId?: string;
  name: string;
  description: string;
  networkId: string;
  networkName: string | null;
  state: SwarmState;
  error: string | null;
  nodeCount: number;
  readyCount: number;
  managerCount: number;
  stackCount: number;
  warnings: SwarmWarning[];
  createdAt: string;
  startedAt: string | null;
}

export interface SwarmList {
  items: Swarm[];
  total: number;
}

export interface SwarmNode {
  id: string;
  subscriptionId: string;
  itemId: string;
  subscriptionNumber: string | null;
  name: string | null;
  hostname: string | null;
  role: SwarmRole;
  actualRole: SwarmRole | null;
  availability: SwarmAvailability;
  state: SwarmNodeState;
  reason: SwarmNodeReason | null;
  error: string | null;
  leader: boolean;
  taskCount: number;
  address: string | null;
  endsAt: string | null;
  joinedAt: string | null;
}

export interface SwarmStack {
  id: string;
  name: string;
  state: SwarmStackState;
  error: string | null;
  lastDeployedAt: string | null;
  updatedAt: string;
  /** Services with local data that failed as often as `max_attempts` allows and are not started again. */
  stoppedServices: string[];
  /** Add-on that manages the stack: read-only here. */
  owner?: ContainerManagerOwner | null;
}

export interface SwarmStackHint {
  code: 'ignored_option' | 'build_unsupported' | 'stop_first' | 'short_grace' | 'unlocked_volume';
  service: string;
  value: string;
}

export interface SwarmStackDetail extends SwarmStack {
  composeYaml: string;
  env: string;
  limits: ComposeServiceLimits[];
  hints: SwarmStackHint[];
  /** Local data of its services: where and why they are pinned. */
  volumes: SwarmVolume[];
}

export interface SwarmDetail extends Swarm {
  nodes: SwarmNode[];
  stacks: SwarmStack[];
  addressPool: string | null;
  mtu: number | null;
  sharedNetwork: string;
  recommendedManagers: number;
}

/** Why a swarm cannot be recovered (now). */
export type SwarmRecoveryRefusal = 'working' | 'enough_managers' | 'no_manager' | 'recovering';

export interface SwarmRecoveryManager {
  nodeId: string;
  name: string;
  answers: boolean;
  /** Can start the swarm again. */
  candidate: boolean;
  /** Stands for this one and exactly these managers in this state. */
  confirm: string | null;
}

/** Whether a swarm whose managers lost their majority can start again with one of them, as the servers say now. */
export interface SwarmRecovery {
  possible: boolean;
  reason: SwarmRecoveryRefusal | null;
  managers: SwarmRecoveryManager[];
}

export interface SwarmServiceTask {
  id: string;
  name: string;
  node: string;
  dockerNodeId: string | null;
  state: string;
  since: string;
  desiredState: string;
  error: string | null;
}

export interface SwarmService {
  id: string;
  name: string;
  stack: string | null;
  image: string;
  mode: 'replicated' | 'global' | 'job';
  replicas: number;
  running: number;
  ports: Array<{ protocol: 'tcp' | 'udp'; target: number; published: number | null }>;
  limits: ContainerLimits;
  /** Keeps local data without protection (not deployed as a stack here). */
  unprotected: boolean;
  owner?: ContainerManagerOwner | null;
  tasks: SwarmServiceTask[];
}

export interface SwarmServices {
  services: SwarmService[];
  collectedAt: string;
}

export interface SwarmLogs {
  serviceId: string;
  lines: string[];
  truncated: boolean;
  tail: number;
  collectedAt: string;
}

export interface SwarmChange {
  id: string;
  kind: string;
  status: 'done' | 'failed';
  details: Record<string, string | number | boolean>;
  error: string | null;
  actorUserId: string | null;
  asAdmin: boolean;
  createdAt: string;
}

export interface SwarmServerOption {
  subscriptionId: string;
  itemId: string;
  subscriptionNumber: string | null;
  name: string | null;
  hostname: string | null;
  swarmId: string | null;
  networkIds: string[];
  missing: SwarmNodeReason[];
}

export interface SwarmOptions {
  networks: Array<{ id: string; name: string; ipv4Cidr: string }>;
  servers: SwarmServerOption[];
  canAddMembers: boolean;
}

/** Swarm group of the server's Containers tab. */
export interface ServiceSwarm {
  userId?: string;
  swarm: Swarm | null;
  node: SwarmNode | null;
  available: boolean;
  joinable: Array<Pick<Swarm, 'id' | 'name' | 'networkId' | 'networkName' | 'state'>>;
}

export interface SwarmNodeAssignment {
  subscriptionId: string;
  itemId: string;
  role: SwarmRole;
}

export interface SwarmCreateInput {
  name: string;
  description?: string;
  networkId: string;
  nodes?: SwarmNodeAssignment[];
  /** Administrators only. */
  userId?: string;
}

export interface SwarmStackInput {
  composeYaml: string;
  env: string;
  volumes?: SwarmStackVolumeChoice[];
}
