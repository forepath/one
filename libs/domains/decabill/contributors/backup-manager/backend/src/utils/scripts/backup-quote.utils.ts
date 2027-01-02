/**
 * Exact shell literal. The shared `shellSingleQuote` joins lines and trims, which would break lists (one entry per
 * line), private keys and passwords.
 */
export function quoteExact(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

/** Shell literal with one entry per line. */
export function quoteLines(values: readonly string[]): string {
  return quoteExact(values.join('\n'));
}
