import type {
  SwarmAvailability,
  SwarmNodeReason,
  SwarmNodeState,
  SwarmRole,
} from '../constants/container-swarm.constants';
import type { ContainerSwarmNodeEntity } from '../entities/container-swarm-node.entity';

import type { SwarmNodeFactsRecord, SwarmPublishedPort, SwarmServer } from './swarms.types';

export interface SwarmProbe {
  /** `inactive`, `active`, `pending`, `locked`, `error`. */
  localState: string;
  nodeId: string | null;
  nodeAddress: string | null;
  clusterId: string | null;
  isManager: boolean;
  /** Decabill id of the swarm the host was put into, and the node id it got there. */
  marker: string | null;
  markerNodeId: string | null;
  firewallBackend: string | null;
  liveRestore: boolean;
  /** Ranges in use on the host: routes and local Docker networks. */
  cidrs: string[];
  /** Swarm ports something else listens on. */
  busyPorts: number[];
}

export interface SwarmNodeObservation {
  dockerNodeId: string;
  hostname: string;
  address: string;
  role: SwarmRole;
  availability: string;
  ready: boolean;
  leader: boolean;
  /** Has a vote among the managers; Docker takes it away a moment after the role changed. */
  voter: boolean;
  tasks: number;
  /** Everything placement rules can ask for; the labels also pin volumes. */
  facts: SwarmNodeFactsRecord;
}

export interface SwarmObservation {
  nodes: SwarmNodeObservation[];
  ports: SwarmPublishedPort[];
  stacks: string[];
  /** Services with local data (`<stack>_<service>`) that Swarm no longer starts: `max_attempts` is used up. */
  stopped: string[];
  /** Ids of services whose containers Swarm no longer places, although it says they wait. */
  forgotten: string[];
}

export interface SwarmNodeFacts {
  role: SwarmRole;
  state: SwarmNodeState;
  availability: SwarmAvailability;
  reason?: SwarmNodeReason | null;
  /** The service ends (cancelled). */
  ending: boolean;
}

/** What the host of a node says about its swarm, also while the managers have no majority. */
export interface SwarmHostStatus {
  /** In the swarm Decabill put it into. */
  own: boolean;
  nodeId: string | null;
  isManager: boolean;
  /** It reaches a leader: the swarm works. */
  hasLeader: boolean;
  /** Docker ids of the managers it knows, itself included. */
  managers: string[];
}

/** A server of the swarm and what it says right now; no status: it does not answer. */
export interface SwarmHostLook {
  node: ContainerSwarmNodeEntity;
  server: SwarmServer | null;
  status: SwarmHostStatus | null;
}
