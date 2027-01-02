import type { ContainerActor } from './container-projects.types';

/** A customer (`userId`) or an administrator (`asAdmin`). */
export type SwarmActor = ContainerActor;

export type SwarmState =
  | 'planned'
  | 'starting'
  | 'active'
  | 'degraded'
  | 'unreachable'
  | 'recovering'
  | 'failed'
  | 'dissolving';

export type SwarmAvailability = 'active' | 'drain';

/** `waiting`: something is missing on the server. */
export type SwarmNodeState = 'planned' | 'waiting' | 'joining' | 'ready' | 'leaving' | 'failed' | 'unreachable';

export interface SwarmNodeInfo {
  subscriptionId: string;
  itemId: string;
  name: string | null;
  availability: SwarmAvailability;
  state: SwarmNodeState;
  /** It is in the Docker swarm. */
  joined: boolean;
}

export interface SwarmInfo {
  id: string;
  userId: string;
  name: string;
  state: SwarmState;
  /** Docker runs it: stacks are deployed as soon as they are saved. */
  started: boolean;
  /** Overlay network every stack may join. */
  sharedNetwork: string;
  /** Without servers that are leaving. */
  nodes: SwarmNodeInfo[];
}
