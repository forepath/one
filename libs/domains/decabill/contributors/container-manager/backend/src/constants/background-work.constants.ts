/** A server that did not answer is asked again by jobs after this time, the longer it is away the later. */
export const UNREACHABLE_RETRY_MS: readonly number[] = [60_000, 2 * 60_000, 5 * 60_000];

/** Work on different servers or swarms at a time, in every job. */
export const PARALLEL_LIMIT = 8;

/** A job waits this long for its work. The jobs of an add-on run one after the other. */
export const JOB_WAIT_MS = 20_000;

/** How long the job waits for a swarm before it goes on with the next. */
export const JOB_SWARM_TIMEOUT_MS = 60_000;
