/** Why a swarm cannot be recovered (now). */
export const SWARM_RECOVERY_REFUSALS = [
  /** A manager reaches a leader: the swarm works or comes back by itself. */
  'working',
  /** Enough managers answer to elect a leader on their own. */
  'enough_managers',
  /** No manager answers that could start the swarm again. */
  'no_manager',
  /** The server that was chosen is doing it. */
  'recovering',
] as const;

export type SwarmRecoveryRefusal = (typeof SWARM_RECOVERY_REFUSALS)[number];
