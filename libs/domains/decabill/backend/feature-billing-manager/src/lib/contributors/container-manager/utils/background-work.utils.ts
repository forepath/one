import { AsyncLocalStorage } from 'node:async_hooks';

import { SshHostKeyMismatchError } from '../../../services/ssh-executor.service';

/**
 * Work of jobs on the servers of customers. Any of them can be off at any time, and it takes a minute to find that out:
 * that must not hold up the others.
 */

const background = new AsyncLocalStorage<boolean>();

/** What nobody waits for: a server that did not answer lately is not asked again, see {@link ServerReachability}. */
export const inBackground = <T>(work: () => T): T => background.run(true, work);

/** What somebody asked for, also when it is started by a job. */
export const onRequest = <T>(work: () => T): T => background.run(false, work);

/** A server that did not answer is asked again by jobs after this time, the longer it is away the later. */
export const UNREACHABLE_RETRY_MS: readonly number[] = [60_000, 2 * 60_000, 5 * 60_000];
/** Servers nobody asked for this long are forgotten: they may not exist any more. */
const FORGET_MS = 60 * 60_000;

/** The server did not answer a moment ago. */
export class ServerNotAskedError extends Error {
  constructor() {
    super('The server does not answer');
    this.name = 'ServerNotAskedError';
  }
}

/** Remembers which servers do not answer, in this process. */
export class ServerReachability {
  private readonly away = new Map<string, { failures: number; until: number }>();

  /** Asks the server, unless a job does so too soon after it did not answer. Any answer counts. */
  async ask<T>(itemId: string, work: () => Promise<T>, now = () => Date.now()): Promise<T> {
    if (background.getStore() && (this.away.get(itemId)?.until ?? 0) > now()) throw new ServerNotAskedError();

    try {
      const result = await work();

      this.away.delete(itemId);

      return result;
    } catch (error) {
      if (answered(error)) this.away.delete(itemId);
      else this.missed(itemId, now());

      throw error;
    }
  }

  /** It was seen: jobs ask it again at once. */
  isBack(itemId: string): void {
    this.away.delete(itemId);
  }

  private missed(itemId: string, now: number): void {
    for (const [id, { until }] of this.away) {
      if (until + FORGET_MS < now) this.away.delete(id);
    }

    const before = this.away.get(itemId);

    // Several at the same time count once.
    if (before && before.until > now) return;

    const failures = (before?.failures ?? 0) + 1;
    const wait = UNREACHABLE_RETRY_MS[Math.min(failures, UNREACHABLE_RETRY_MS.length) - 1] as number;

    this.away.set(itemId, { failures, until: now + wait });
  }
}

/** The command took too long, or the server is another one: both need an answer. */
function answered(error: unknown): boolean {
  return (
    error instanceof SshHostKeyMismatchError || (error instanceof Error && /command timed out/i.test(error.message))
  );
}

/** Work on different servers or swarms at a time, in every job. */
export const PARALLEL_LIMIT = 8;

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
  const worker = async () => {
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

/** A job waits this long for its work. The jobs of an add-on run one after the other. */
export const JOB_WAIT_MS = 20_000;

/** Work that outlives the run of its job is not started a second time beside itself. */
export class JobRuns {
  private readonly running = new Set<string>();

  async run(key: string, work: () => Promise<void>, waitMs = JOB_WAIT_MS): Promise<void> {
    if (this.running.has(key)) return;

    this.running.add(key);

    await withinTime(
      work().finally(() => this.running.delete(key)),
      waitMs,
    );
  }
}
