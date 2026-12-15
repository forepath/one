/**
 * Shell scripts for compose projects (pure; exported for tests). File contents travel base64-encoded on stdin (never in
 * the command line) and every name and path is validated and single-quoted, so nothing a user types reaches the shell
 * unescaped.
 */

/** Base directory of projects created from the Container Manager (`/opt/compose/<name>`). */
export const COMPOSE_BASE_DIRECTORY = '/opt/compose';
/** Compose project names as Docker accepts them (lower case, digits, `_`, `-`). */
export const COMPOSE_PROJECT_NAME_PATTERN = /^[a-z0-9][a-z0-9_-]{0,62}$/;
/** Absolute host paths of compose files and directories (no spaces, quotes or `..`). */
const HOST_PATH_PATTERN = /^\/[A-Za-z0-9._@+/-]{1,500}$/;

export const COMPOSE_FILE_MAX_BYTES = 128 * 1024;
export const ENV_FILE_MAX_BYTES = 64 * 1024;
/** Exit code of the deploy script when `docker compose config` rejects the files (nothing was applied). */
export const COMPOSE_INVALID_EXIT_CODE = 3;

export interface ComposeLocation {
  name: string;
  directory: string;
  /** Compose files of the project (several when it was started with more than one `-f`). */
  configFiles: string[];
}

export interface ComposeDeployOptions {
  /** `docker compose pull` before starting. */
  pull?: boolean;
  /** `--renew-anon-volumes`: recreate anonymous volumes instead of reusing their data. */
  renewVolumes?: boolean;
  /** `--force-recreate`: recreate containers even when nothing changed (redeploy). */
  forceRecreate?: boolean;
}

export function isComposeProjectName(name: string): boolean {
  return COMPOSE_PROJECT_NAME_PATTERN.test(name);
}

export function isSafeHostPath(path: string): boolean {
  return HOST_PATH_PATTERN.test(path) && !path.split('/').includes('..');
}

export function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

function base64(text: string): string {
  return Buffer.from(text, 'utf8').toString('base64');
}

/** Directory of a new project. */
export function managedComposeDirectory(name: string): string {
  return `${COMPOSE_BASE_DIRECTORY}/${name}`;
}

/** Project location from one `docker compose ls --format json` entry (null when unusable). */
export function parseComposeLsEntry(entry: Record<string, unknown>): ComposeLocation | null {
  const name = typeof entry['Name'] === 'string' ? entry['Name'] : '';
  const configFiles = String(entry['ConfigFiles'] ?? '')
    .split(',')
    .map((file) => file.trim())
    .filter(Boolean);

  if (!isComposeProjectName(name) || configFiles.length === 0 || !configFiles.every(isSafeHostPath)) {
    return null;
  }

  return { name, directory: configFiles[0]!.replace(/\/[^/]+$/, '') || '/', configFiles };
}

/** `docker compose` with the project's name, directory and files. */
function composeCommand(location: ComposeLocation, files: readonly string[] = location.configFiles): string {
  return [
    'docker compose',
    `-p ${shellQuote(location.name)}`,
    `--project-directory ${shellQuote(location.directory)}`,
    ...files.map((file) => `-f ${shellQuote(file)}`),
  ].join(' ');
}

function upCommand(location: ComposeLocation, options: ComposeDeployOptions): string {
  return [
    `${composeCommand(location)} up -d --remove-orphans`,
    options.forceRecreate ? '--force-recreate' : '',
    options.renewVolumes ? '--renew-anon-volumes' : '',
  ]
    .filter(Boolean)
    .join(' ');
}

/** Prints the compose file and `.env` base64-encoded between markers. */
export function composeReadScript(location: ComposeLocation): string {
  const file = location.configFiles[0]!;
  const env = `${location.directory}/.env`;

  return [
    `echo '@@compose'`,
    `base64 -w0 ${shellQuote(file)}`,
    `echo`,
    `echo '@@env'`,
    `if [ -f ${shellQuote(env)} ]; then base64 -w0 ${shellQuote(env)}; fi`,
    `echo`,
  ].join('; ');
}

export function parseComposeReadOutput(raw: string): { composeYaml: string; env: string } {
  const decode = (marker: string) => {
    const match = new RegExp(`@@${marker}\\n([A-Za-z0-9+/=]*)`).exec(raw.replace(/\r\n/g, '\n'));

    return match?.[1] ? Buffer.from(match[1], 'base64').toString('utf8') : '';
  };

  return { composeYaml: decode('compose'), env: decode('env') };
}

/**
 * stdin of {@link composeDeployScript} with files: the compose file and the `.env`, base64-encoded, one line each (an
 * empty second line: no `.env`).
 */
export function composeDeployInput(files: { composeYaml: string; env: string }): string {
  return `${base64(files.composeYaml)}\n${files.env.trim() ? base64(files.env) : ''}\n`;
}

/**
 * With `withFiles`: reads the files from stdin ({@link composeDeployInput}) into a temporary directory, validates them
 * with `docker compose config` (exit `COMPOSE_INVALID_EXIT_CODE` without touching the project) and installs them (an
 * empty `.env` removes the file). Without it the current files are kept (redeploy). Then optionally pulls and runs
 * `up -d`.
 */
export function composeDeployScript(
  location: ComposeLocation,
  options: ComposeDeployOptions,
  withFiles = false,
): string {
  const dir = shellQuote(location.directory);
  const lines = ['set -e', `mkdir -p ${dir}`];

  if (withFiles) {
    const target = location.configFiles[0]!;
    const env = shellQuote(`${location.directory}/.env`);

    lines.push(
      'T=$(mktemp -d)',
      `trap 'rm -rf "$T"' EXIT`,
      'IFS= read -r C',
      'IFS= read -r E',
      `printf %s "$C" | base64 -d > "$T/compose.yaml"`,
      `if [ -n "$E" ]; then printf %s "$E" | base64 -d > "$T/.env"; else : > "$T/.env"; fi`,
      `if ! ${composeCommand(location, ['$T/compose.yaml']).replace(`'$T/compose.yaml'`, '"$T/compose.yaml"')} --env-file "$T/.env" config -q; then exit ${COMPOSE_INVALID_EXIT_CODE}; fi`,
      `cp "$T/compose.yaml" ${shellQuote(target)}`,
      `if [ -n "$E" ]; then install -m 600 "$T/.env" ${env}; else rm -f ${env}; fi`,
    );
  } else {
    lines.push(`if ! ${composeCommand(location)} config -q; then exit ${COMPOSE_INVALID_EXIT_CODE}; fi`);
  }

  if (options.pull) {
    lines.push(`${composeCommand(location)} pull --quiet`);
  }

  lines.push(upCommand(location, options));

  return lines.join('\n');
}

/** `docker compose down` (optionally with volumes); removes the directory of projects the Container Manager created. */
export function composeRemoveScript(
  location: ComposeLocation,
  options: { volumes?: boolean; removeDirectory?: boolean },
): string {
  const lines = ['set -e', `${composeCommand(location)} down --remove-orphans${options.volumes ? ' --volumes' : ''}`];

  if (options.removeDirectory && location.directory.startsWith(`${COMPOSE_BASE_DIRECTORY}/`)) {
    lines.push(`rm -rf -- ${shellQuote(location.directory)}`);
  }

  return lines.join('\n');
}
