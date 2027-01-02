import { spawnSync } from 'child_process';

export const hasBash = !spawnSync('bash', ['-c', 'true']).error;

export function bashSyntaxError(script: string): string | null {
  const result = spawnSync('bash', ['-n'], { input: script, encoding: 'utf-8' });

  if (result.error) return null;

  return result.status === 0 ? null : result.stderr;
}
