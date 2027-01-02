/** Without a value the search is off. */
export function isWebsearchOn(value: unknown): boolean {
  return value !== false && value !== undefined;
}
