import { spawnSync } from 'child_process';

/** `null` if the script is valid, or if there is no Bash here. */
export function bashSyntaxError(script: string): string | null {
  const result = spawnSync('bash', ['-n'], { input: script, encoding: 'utf-8' });

  if (result.error) return null;

  return result.status === 0 ? null : result.stderr;
}
