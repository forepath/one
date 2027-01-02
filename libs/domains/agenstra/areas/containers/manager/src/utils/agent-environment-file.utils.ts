/**
 * Conventional variable names (plus `.` and `-`, which some tools use). Rejects everything that could be
 * misread by the environment file format or a consumer: `=`/NUL separators, option-like names (`-i`) and
 * exported Bash functions (`BASH_FUNC_name%%`), which Bash would import as executable code.
 * The worker entrypoint applies the same rule.
 */
const ENVIRONMENT_VARIABLE_NAME_PATTERN = /^[A-Za-z_][A-Za-z0-9_.-]*$/;

/** Throws when a variable name does not match {@link ENVIRONMENT_VARIABLE_NAME_PATTERN}. */
export function assertValidEnvironmentVariableName(name: string): void {
  if (!ENVIRONMENT_VARIABLE_NAME_PATTERN.test(name)) {
    throw new Error(`Invalid environment variable name '${name.replace(/\0/g, '\\0')}'`);
  }
}

/**
 * Serializes an environment map into the NUL-separated `KEY=VALUE` file format.
 * Keys are sorted so identical environments produce identical files.
 */
export function serializeEnvironmentFile(env: Record<string, string>): Buffer {
  const entries = Object.keys(env)
    .sort()
    .map((key) => {
      assertValidEnvironmentVariableName(key);
      const value = env[key] ?? '';

      if (value.includes('\0')) {
        throw new Error(`Environment variable '${key}' must not contain NUL characters`);
      }

      return `${key}=${value}\0`;
    });

  return Buffer.from(entries.join(''), 'utf-8');
}

/** Parses the NUL-separated `KEY=VALUE` file format; malformed entries are ignored. */
export function parseEnvironmentFile(content: Buffer | string): Record<string, string> {
  const text = Buffer.isBuffer(content) ? content.toString('utf-8') : content;
  const env: Record<string, string> = {};

  for (const entry of text.split('\0')) {
    const separator = entry.indexOf('=');

    if (separator <= 0 || entry.startsWith('-')) {
      continue;
    }

    env[entry.slice(0, separator)] = entry.slice(separator + 1);
  }

  return env;
}

/** Converts an environment map into Docker `KEY=VALUE` strings (e.g. exec `Env`). */
export function toDockerEnvList(env: Record<string, string>): string[] {
  return Object.entries(env).map(([key, value]) => `${key}=${value}`);
}

/** Parses Docker `Config.Env` strings into a map (first `=` separates name and value). */
export function parseDockerEnvList(envList: readonly string[] | undefined | null): Record<string, string> {
  const env: Record<string, string> = {};

  for (const entry of envList ?? []) {
    const [key, ...valueParts] = entry.split('=');

    if (key) {
      env[key] = valueParts.join('=');
    }
  }

  return env;
}
