const ENTRY_VERSION_HEADER = 'X-Entry-Version';

/**
 * Options for a request that changes an entry: `http.patch(url, dto, withVersion(offer.version))`. With automatic
 * saving, wait for the answer and use its version for the next request.
 */
export function withVersion(version: string): { headers: Record<string, string> } {
  return { headers: { [ENTRY_VERSION_HEADER]: version } };
}
