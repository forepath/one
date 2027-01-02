import type { EGRESS_EVENTS } from './egress-events.constants';

export type EgressEventType = (typeof EGRESS_EVENTS)[number];

/** Requests of an environment with the same target and the same answer, counted together. */
export interface EgressDecision {
  agentId: string;
  kind: string;
  decision: string;
  host?: string | null;
  rule?: string | null;
  matchedEntry?: string | null;
  matchedSource?: string | null;
  method?: string | null;
  count: number;
  firstSeenAt: string;
  lastSeenAt: string;
  /** Other targets that had no event of their own. */
  omittedDecisions?: number;
}

export interface EgressGuardFailure {
  agentId: string;
  message: string;
  occurredAt: string;
}
