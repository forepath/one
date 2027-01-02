export function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function mapWithConcurrency<T>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  let next = 0;
  const n = Math.max(1, Math.min(limit, items.length));

  if (items.length === 0) return;

  await Promise.all(
    Array.from({ length: n }, async () => {
      while (next < items.length) {
        const current = next;

        next += 1;
        await worker(items[current]);
      }
    }),
  );
}
