/** `.env` text with each value replaced by dots; comments, blank lines and keys stay as they are. */
export function maskEnvValues(env: string): string {
  return env
    .split('\n')
    .map((line) =>
      /^\s*#/.test(line) || !line.includes('=') ? line : `${line.slice(0, line.indexOf('=') + 1)}••••••••`,
    )
    .join('\n')
    .trimEnd();
}
