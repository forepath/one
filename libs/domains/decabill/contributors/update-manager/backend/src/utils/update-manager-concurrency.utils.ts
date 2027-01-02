/** Runs the worker for all items, at most `limit` at the same time. */
export async function forEachWithLimit<T>(
  items: readonly T[],
  limit: number,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  if (items.length === 0) return;

  let next = 0;
  const lanes = Math.max(1, Math.min(limit, items.length));

  await Promise.all(
    Array.from({ length: lanes }, async () => {
      while (next < items.length) {
        const current = next;

        next += 1;
        await worker(items[current]);
      }
    }),
  );
}
