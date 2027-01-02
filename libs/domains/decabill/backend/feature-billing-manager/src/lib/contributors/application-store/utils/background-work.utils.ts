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
