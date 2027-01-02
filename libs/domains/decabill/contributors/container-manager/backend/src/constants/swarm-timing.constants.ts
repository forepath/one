import {
  SWARM_NOTICE_MAJORITY,
  SWARM_NOTICE_NODE,
  SWARM_NOTICE_STACK,
  SWARM_NOTICE_UNREACHABLE,
} from './container-swarm.constants';

/** What may be open for a server when it is no longer part of the swarm. */
export const SWARM_NOTICES_OF_NODE = [
  SWARM_NOTICE_NODE,
  SWARM_NOTICE_UNREACHABLE,
  SWARM_NOTICE_MAJORITY,
  SWARM_NOTICE_STACK,
];

export const DEBOUNCE_MS = 500;

/** Docker takes a few seconds for a change of a role. */
export const DEMOTION_POLL_MS = 2_000;

export const DRAIN_POLL_MS = 5_000;

export const JOIN_TIMEOUT_MS = 120_000;

export const RETURN_SLOW_POLL_MS = 20_000;

/** Former managers of a recovered swarm are looked for this often, for half an hour; then with every job. */
export const REJOIN_POLL_MS = 10_000;

/** After a loss of the majority, Docker shows servers as down until each has reached the new leader. */
export const SETTLE_MS = 2 * 60_000;
