/** Runs it for all items, a limited number of them at the same time. */
export async function forEachParallel<T>(
  items: readonly T[],
  concurrency: number,
  run: (item: T) => Promise<void>,
): Promise<void> {
  let next = 0;

  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length) }, async () => {
      while (next < items.length) {
        const item = items[next] as T;

        next += 1;
        await run(item);
      }
    }),
  );
}
