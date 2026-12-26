/** Public list prices change rarely; they are the same for every account and carry no account data. */
const CACHE_TTL_MS = 6 * 60 * 60_000;
const MAX_ENTRIES = 200;
const cache = new Map<string, { expiresAt: number; value: Promise<unknown> }>();

/** Shares one load per key between concurrent callers; failures are not kept. */
export async function cachedPublicPrices<T>(key: string, load: () => Promise<T>): Promise<T> {
  const existing = cache.get(key);

  if (existing && existing.expiresAt > Date.now()) {
    return (await existing.value) as T;
  }

  const value = load();

  if (cache.size >= MAX_ENTRIES) {
    cache.delete(cache.keys().next().value as string);
  }

  cache.set(key, { expiresAt: Date.now() + CACHE_TTL_MS, value });

  try {
    return await value;
  } catch (error) {
    cache.delete(key);

    throw error;
  }
}

export function clearPublicPriceCache(): void {
  cache.clear();
}
