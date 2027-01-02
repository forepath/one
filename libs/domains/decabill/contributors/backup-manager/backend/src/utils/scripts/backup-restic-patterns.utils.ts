/**
 * A literal path as a line of a restic pattern file: glob characters escaped, `$` doubled (restic fills in environment
 * variables) and a space at the end kept (restic trims the lines).
 */
export function escapeResticPattern(path: string): string {
  return path
    .replace(/[\\*?[\]]/g, '\\$&')
    .replace(/\$/g, '$$$$')
    .replace(/ $/, '[ ]');
}
