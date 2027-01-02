import type { GRAPH_EVENTS } from './graphs-events.constants';

export type GraphEventType = (typeof GRAPH_EVENTS)[number];

/** The graph from before stays available. */
export interface GraphBuildFailure {
  clientId: string;
  scope: 'workspace';
  failedAt: string;
}
