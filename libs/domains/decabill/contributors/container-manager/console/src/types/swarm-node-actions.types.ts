import type { Swarm, SwarmNode } from './container-swarms.types';

/** `remove`: without the server, which does not answer. `removeFormer`: the same for a manager from before a recovery. */
export type NodeAction = 'promote' | 'demote' | 'drain' | 'activate' | 'leave' | 'remove' | 'removeFormer';

export interface NodeQuestion {
  action: NodeAction;
  title: string;
  message: string;
  danger: boolean;
}

/** What the actions of a server depend on. */
export type SwarmFacts = Pick<Swarm, 'managerCount' | 'nodeCount' | 'state'> & { nodes?: readonly SwarmNode[] };
