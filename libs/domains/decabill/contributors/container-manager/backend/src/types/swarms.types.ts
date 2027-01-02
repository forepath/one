import type { ContainerExecResult } from '@decabill/container-manager-api';
import type { InterconnectMemberInfo } from '@decabill/interconnect-api';
import type { ServiceRecord, SubscriptionRecord } from '@forepath/decabill/backend/util-contributor-host';

import type { SwarmServerOptionDto } from '../dto/container-swarm.dto';
import type { ContainerSwarmNodeEntity } from '../entities/container-swarm-node.entity';
import type { ContainerSwarmEntity } from '../entities/container-swarm.entity';

import type { SwarmObservation, SwarmProbe } from './swarm-state.types';

/** What placement rules of a compose file can ask for, as Docker reported it last. */
export interface SwarmNodeFactsRecord {
  hostname: string;
  os: string;
  arch: string;
  labels: Record<string, string>;
  engineLabels: Record<string, string>;
}

/** Port a service of the swarm publishes: reachable on every node. */
export interface SwarmPublishedPort {
  protocol: 'tcp' | 'udp';
  port: number;
}

export type SwarmNodePatch = Partial<
  Omit<
    ContainerSwarmNodeEntity,
    'id' | 'tenantId' | 'swarmId' | 'swarm' | 'item' | 'itemId' | 'subscriptionId' | 'createdAt' | 'updatedAt'
  >
>;

export type SwarmPatch = Partial<
  Pick<
    ContainerSwarmEntity,
    | 'name'
    | 'description'
    | 'state'
    | 'clusterId'
    | 'networksReady'
    | 'addressPool'
    | 'mtu'
    | 'rotateTokens'
    | 'dissolveForce'
    | 'publishedPorts'
    | 'error'
    | 'startedAt'
    | 'lastCheckedAt'
  >
>;

export interface SwarmNoticeTarget {
  subscriptionId: string;
  itemId: string;
}

/** Milliseconds until the swarm needs another look; null: with the next job. */
export type NextRun = number | null;

export interface Manager {
  node: ContainerSwarmNodeEntity;
  server: SwarmServer;
}

export interface JoinCandidate extends Manager {
  member: InterconnectMemberInfo;
  probe: SwarmProbe;
}

/** What a swarm needs to know about one server. */
export interface SwarmServer {
  item: ServiceRecord;
  subscription: SubscriptionRecord;
  name: string | null;
  missing: SwarmServerOptionDto['missing'];
  /** The service was cancelled. */
  ending: boolean;
  endsAt: Date | null;
}

/** One look at a running swarm: what the reconciler knows at this moment. */
export interface SwarmPass {
  swarm: ContainerSwarmEntity;
  nodes: ContainerSwarmNodeEntity[];
  servers: Map<string, SwarmServer>;
  manager: { node: ContainerSwarmNodeEntity; server: SwarmServer };
  observation: SwarmObservation;
}

export interface SwarmLeaveOptions {
  /** Does not wait for servers that do not answer. */
  force?: boolean;
  /** Forced although it is a manager from before a recovery, which could go on as a second swarm. */
  formerManager?: boolean;
  /** Services with local data stop: known and wanted. */
  /** Stands for the volumes the customer was shown. */
  confirm?: string;
}

/** Runs scripts on the servers of a swarm. */
export interface SwarmCommandRunner {
  run(
    server: SwarmServer,
    script: string,
    options?: { timeoutMs?: number; input?: string; sensitive?: boolean },
  ): Promise<ContainerExecResult>;
}
