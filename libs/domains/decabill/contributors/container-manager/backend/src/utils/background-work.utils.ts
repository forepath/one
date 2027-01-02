import { AsyncLocalStorage } from 'node:async_hooks';

import { PARALLEL_LIMIT } from '../constants/background-work.constants';

/**
 * Work of jobs on the servers of customers. Any of them can be off at any time, and it takes a minute to find that out:
 * that must not hold up the others.
 */

export const background = new AsyncLocalStorage<boolean>();

/** What nobody waits for: a server that did not answer lately is not asked again, see {@link ServerReachability}. */
export const inBackground = <T>(work: () => T): T => background.run(true, work);

/** What somebody asked for, also when it is started by a job. */
export const onRequest = <T>(work: () => T): T => background.run(false, work);

/** A few at a time; those with the same key one after the other. The first error is thrown after all are done. */
export async function inParallel<T>(
  items: readonly T[],
  keyOf: (item: T) => string,
  work: (item: T) => Promise<void>,
  limit = PARALLEL_LIMIT,
): Promise<void> {
  const groups = new Map<string, T[]>();

  for (const item of items) groups.set(keyOf(item), [...(groups.get(keyOf(item)) ?? []), item]);

  const queue = [...groups.values()];
  const errors: unknown[] = [];
  const worker = async (): Promise<void> => {
    for (let group = queue.shift(); group; group = queue.shift()) {
      for (const item of group) {
        try {
          await work(item);
        } catch (error) {
          errors.push(error);
        }
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(limit, queue.length) }, worker));

  if (errors.length > 0) throw errors[0];
}

/** Waits for the work, but not longer than the time; then it goes on by itself. False: it does. */
export async function withinTime(work: Promise<unknown>, timeoutMs: number): Promise<boolean> {
  let timer: NodeJS.Timeout | undefined;

  try {
    return await Promise.race([
      work.then(() => true),
      new Promise<boolean>((resolve) => {
        timer = setTimeout(() => resolve(false), timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
