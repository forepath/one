/**
 * Shell scripts for compose projects (pure; exported for tests). File contents travel base64-encoded on stdin (never in
 * the command line) and every name and path is validated and single-quoted, so nothing a user types reaches the shell
 * unescaped.
 */

import { parse as parseYaml } from 'yaml';

import {
  CONTAINER_OWNED_EXIT_CODE,
  CONTAINER_OWNER_LABEL,
  CONTAINER_OWNER_MODULE_PATTERN,
} from '../constants/container-manager.constants';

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
  guard?: { allowedOwner?: string },
): string {
  const dir = shellQuote(location.directory);
  const lines = ['set -e'];

  if (guard) {
    lines.push(ownedGuardScript({ kind: 'compose', name: location.name }, guard.allowedOwner));
  }

  lines.push(`mkdir -p ${dir}`);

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
  guard?: { allowedOwner?: string },
): string {
  const lines = ['set -e'];

  if (guard) {
    lines.push(ownedGuardScript({ kind: 'compose', name: location.name }, guard.allowedOwner));
  }

  lines.push(`${composeCommand(location)} down --remove-orphans${options.volumes ? ' --volumes' : ''}`);

  if (options.removeDirectory && location.directory.startsWith(`${COMPOSE_BASE_DIRECTORY}/`)) {
    lines.push(`rm -rf -- ${shellQuote(location.directory)}`);
  }

  return lines.join('\n');
}

/**
 * Ownership guard (shell): exits `CONTAINER_OWNED_EXIT_CODE` (owner key on stderr as `owned:<module>`) when the
 * resource carries an ownership label of another add-on. `allowedOwner` lets that owner itself pass (module API).
 * Docker prints `<no value>` for a missing label on some versions; both count as "no owner".
 */
export function ownedGuardScript(
  resource: { kind: 'container' | 'volume' | 'network'; id: string } | { kind: 'compose'; name: string },
  allowedOwner?: string,
): string {
  const label = CONTAINER_OWNER_LABEL;
  let read: string;

  switch (resource.kind) {
    case 'container':
      read = `docker inspect -f '{{index .Config.Labels "${label}"}}' ${shellQuote(resource.id)} 2>/dev/null || true`;
      break;
    case 'volume':
      read = `docker volume inspect -f '{{index .Labels "${label}"}}' ${shellQuote(resource.id)} 2>/dev/null || true`;
      break;
    case 'network':
      read = `docker network inspect -f '{{index .Labels "${label}"}}' ${shellQuote(resource.id)} 2>/dev/null || true`;
      break;
    case 'compose':
      read =
        `docker ps -a --filter ${shellQuote(`label=com.docker.compose.project=${resource.name}`)} ` +
        `--format '{{.Label "${label}"}}' 2>/dev/null | grep -v -e '^$' -e '^<no value>$' | head -n 1 || true`;
      break;
  }

  const allowed = allowedOwner && CONTAINER_OWNER_MODULE_PATTERN.test(allowedOwner) ? `|${allowedOwner}` : '';

  return [
    `__o=$(${read})`,
    `case "$__o" in ''|'<no value>'${allowed}) ;; *) printf 'owned:%s\\n' "$__o" >&2; exit ${CONTAINER_OWNED_EXIT_CODE};; esac`,
  ].join('\n');
}

/** Owner module from the stderr of a refused guard (null when the refusal is not an ownership one). */
export function parseOwnedRefusal(stderr: string | undefined): string | null {
  const match = /owned:([a-z][a-z0-9-]{0,63})/.exec(stderr ?? '');

  return match?.[1] ?? null;
}

/** True when a compose file or `.env` sets the ownership labels (reserved for the owning add-on). */
export function setsOwnershipLabel(text: string): boolean {
  return text.includes(CONTAINER_OWNER_LABEL) || composeLabelKeys(text).some(isReservedLabelKey);
}

/** Reserved after YAML decoding (escapes such as `io.decabill\x2eowner`), or not literal (interpolated key). */
function isReservedLabelKey(key: string): boolean {
  return key.includes('$') || key.trim().toLowerCase().startsWith('io.decabill.');
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

/** Decoded label keys of every service, network and volume of a compose file (none when it does not parse). */
function composeLabelKeys(text: string): string[] {
  let document: unknown;

  try {
    document = parseYaml(text, { merge: true, maxAliasCount: 100 });
  } catch {
    return [];
  }

  const root = asRecord(document);
  const keys: string[] = [];

  for (const section of ['services', 'networks', 'volumes']) {
    for (const definition of Object.values(asRecord(root?.[section]) ?? {})) {
      const labels = asRecord(definition)?.['labels'];

      if (Array.isArray(labels)) {
        keys.push(
          ...labels
            .filter((entry): entry is string => typeof entry === 'string')
            .map((entry) => entry.split('=')[0] ?? ''),
        );
      } else {
        keys.push(...Object.keys(asRecord(labels) ?? {}));
      }
    }
  }

  return keys;
}
