import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * Work of jobs on the servers of customers. Any of them can be off at any time, and it takes a minute to find that out:
 * that must not hold up the others.
 */

export const background = new AsyncLocalStorage<boolean>();

/** What nobody waits for: a server that did not answer lately is not asked again, see {@link ServerReachability}. */
export const inBackground = <T>(work: () => T): T => background.run(true, work);

/** What somebody asked for, also when it is started by a job. */
export const onRequest = <T>(work: () => T): T => background.run(false, work);
