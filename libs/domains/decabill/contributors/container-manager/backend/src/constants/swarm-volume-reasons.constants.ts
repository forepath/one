import {
  SWARM_NOTICE_VOLUME_MISSING,
  SWARM_NOTICE_VOLUME_OUTDATED,
  SWARM_NOTICE_VOLUME_WAITING,
} from './container-swarm-volumes.constants';

/** Entry of the candidates for a server that did not answer: nobody knows whether it has data. */
export const UNCHECKED_SOURCE = 'unchecked';

/** What went wrong with a command (they return null when all is well). `unreachable`: nothing is known, try again later. */
/**
 * A copy on which no service ever started. `held`: nothing has to wait for its server; once that answers, it is locked
 * like every other old copy.
 */
export const ABANDONED_COPY = { state: 'retired', held: true } as const;

export const VOLUME_NOTICES = {
  waiting: SWARM_NOTICE_VOLUME_WAITING,
  missing: SWARM_NOTICE_VOLUME_MISSING,
  outdated: SWARM_NOTICE_VOLUME_OUTDATED,
} as const;
