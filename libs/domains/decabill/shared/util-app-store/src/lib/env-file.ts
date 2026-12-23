import { ENV_KEY_PATTERN } from './constants';

/**
 * `.env` files of installations. Every value is written single-quoted: Docker Compose reads single-quoted values
 * literally (no `${}` interpolation, no escapes), so a value can never reference other variables or inject lines.
 * That leaves single quotes and line breaks as the only characters a value cannot hold; they are refused.
 */

/** Problem of a value for the `.env` file (null when it can be written). */
export function envValueProblem(value: string): string | null {
  if (/['\r\n\0]/.test(value)) return 'may not contain single quotes or line breaks';

  return null;
}

export function formatEnvFile(values: ReadonlyArray<readonly [string, string]>): string {
  const lines: string[] = [];

  for (const [key, value] of values) {
    if (!ENV_KEY_PATTERN.test(key)) throw new Error(`Invalid env key ${key}`);

    const problem = envValueProblem(value);

    if (problem) throw new Error(`${key} ${problem}`);

    lines.push(`${key}='${value}'`);
  }

  return lines.length ? `${lines.join('\n')}\n` : '';
}

/** Reads a `.env` file written by {@link formatEnvFile} (other lines are ignored). */
export function parseEnvFile(text: string): Map<string, string> {
  const values = new Map<string, string>();

  for (const line of text.split('\n')) {
    const match = /^([A-Z][A-Z0-9_]{0,63})='([^'\r\n]*)'$/.exec(line.trim());

    if (match) values.set(match[1]!, match[2]!);
  }

  return values;
}
