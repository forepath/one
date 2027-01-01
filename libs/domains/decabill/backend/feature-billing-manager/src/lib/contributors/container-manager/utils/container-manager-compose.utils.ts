/**
 * Shell scripts for compose projects (pure; exported for tests). File contents travel base64-encoded on stdin (never in
 * the command line) and every name and path is validated and single-quoted, so nothing a user types reaches the shell
 * unescaped.
 */

import {
  CONTAINER_FOREIGN_EXIT_CODE,
  CONTAINER_OWNED_EXIT_CODE,
  CONTAINER_OWNER_LABEL,
  CONTAINER_OWNER_MODULE_PATTERN,
  CONTAINER_OWNER_REF_LABEL,
  CONTAINER_OWNER_REF_PATTERN,
  CONTAINER_TASK_EXIT_CODE,
} from '../constants/container-manager.constants';

import { resolveVariables } from './container-compose-variables.utils';
import {
  COMPOSE_FILE_MAX_BYTES,
  ComposeTooComplexError,
  ComposeTooLargeError,
  readComposeYaml,
} from './container-yaml.utils';

/** Base directory of projects created from the Container Manager (`/opt/compose/<name>`). */
export const COMPOSE_BASE_DIRECTORY = '/opt/compose';
/** Compose project names as Docker accepts them (lower case, digits, `_`, `-`). */
export const COMPOSE_PROJECT_NAME_PATTERN = /^[a-z0-9][a-z0-9_-]{0,62}$/;
/** Absolute host paths of compose files and directories (no spaces, quotes or `..`). */
const HOST_PATH_PATTERN = /^\/[A-Za-z0-9._@+/-]{1,500}$/;

export const ENV_FILE_MAX_BYTES = 64 * 1024;

/** Sizes as they are read from a server and accepted from users. */
export function assertComposeFileSizes(files: { composeYaml: string; env: string }): void {
  if (Buffer.byteLength(files.composeYaml) > COMPOSE_FILE_MAX_BYTES) throw new ComposeTooLargeError();

  if (Buffer.byteLength(files.env) > ENV_FILE_MAX_BYTES) {
    throw new ComposeTooLargeError('The .env file is larger than 64 KiB');
  }
}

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

/** Who may change a project on the server: nobody but this add-on for this purpose, or (without a module) the customer. */
export interface ComposeGuard {
  owner?: ComposeOwner;
  /** Former owners that do not exist any more: a project of theirs may be changed as well. */
  leftOver?: readonly ComposeOwner[];
}

/** Owner of a project deployed through the module API (another add-on). */
export interface ComposeOwner {
  module: string;
  ref: string;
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

/**
 * Prints the compose file and `.env` base64-encoded between markers; of files that are too large only the part that
 * shows it (one byte more than allowed).
 */
export function composeReadScript(location: ComposeLocation): string {
  const file = location.configFiles[0]!;
  const env = `${location.directory}/.env`;

  return [
    `echo '@@compose'`,
    `head -c ${COMPOSE_FILE_MAX_BYTES + 1} ${shellQuote(file)} | base64 -w0`,
    `echo`,
    `echo '@@env'`,
    `if [ -f ${shellQuote(env)} ]; then head -c ${ENV_FILE_MAX_BYTES + 1} ${shellQuote(env)} | base64 -w0; fi`,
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
  guard?: ComposeGuard,
): string {
  const dir = shellQuote(location.directory);
  const lines = ['set -e'];

  if (guard) lines.push(guardOf(location.name, guard, false));

  lines.push(`mkdir -p ${dir}`);

  const replacing = (guard?.leftOver ?? []).length > 0;

  if (withFiles) {
    const target = location.configFiles[0]!;
    const env = shellQuote(`${location.directory}/.env`);

    lines.push(
      'T=$(mktemp -d)',
      ...(replacing ? reconnectLines() : [`trap 'rm -rf "$T"' EXIT`]),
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

  if (replacing && withFiles) lines.push(...takeDownLines(location.name));

  lines.push(upCommand(location, options));

  return lines.join('\n');
}

/**
 * At the end, however it ends: containers of other projects go back into the networks {@link takeDownLines} took them
 * out of, under the same names.
 */
function reconnectLines(): string[] {
  return [
    '__back() {',
    '[ -f "$T/back" ] || return 0',
    'while read -r __n __c __names; do',
    'set --; for __x in $__names; do set -- "$@" --alias "$__x"; done',
    'docker network connect "$@" "$__n" "$__c" </dev/null >/dev/null 2>&1 || true',
    'done < "$T/back"',
    '}',
    `trap '__back; rm -rf "$T"' EXIT`,
    `trap 'exit 130' HUP INT TERM`,
  ];
}

/**
 * Takes the project of a former owner down, its volumes stay. Docker Compose does not change the owner of a network
 * others are connected to: it would stop the project and give up.
 */
function takeDownLines(name: string): string[] {
  const label = shellQuote(`label=com.docker.compose.project=${name}`);

  return [
    `for __n in $(docker network ls --filter ${label} --format '{{.Name}}'); do`,
    'for __c in $(docker ps -aq --no-trunc --filter "network=$__n"); do',
    `[ "$(docker inspect -f '{{index .Config.Labels "com.docker.compose.project"}}' "$__c")" != ${shellQuote(name)} ] || continue`,
    `__x=$(docker inspect -f '{{range $n, $e := .NetworkSettings.Networks}}{{if eq $n "'"$__n"'"}}{{range $e.Aliases}}{{.}} {{end}}{{end}}{{end}}' "$__c")`,
    `printf '%s %s %s\n' "$__n" "$__c" "$__x" >> "$T/back"`,
    'docker network disconnect -f "$__n" "$__c"',
    'done',
    'done',
    downByLabels(name, false),
  ];
}

/** Without the compose file: Docker Compose finds everything by its labels. */
function downByLabels(name: string, volumes: boolean): string {
  return `(cd / && docker compose -p ${shellQuote(name)} down --remove-orphans${volumes ? ' --volumes' : ''} </dev/null)`;
}

/** `docker compose down` (optionally with volumes); removes the directory of projects the Container Manager created. */
export function composeRemoveScript(
  location: ComposeLocation,
  options: { volumes?: boolean; removeDirectory?: boolean },
  guard?: ComposeGuard,
): string {
  const lines = ['set -e'];

  if (guard) lines.push(guardOf(location.name, guard, true));

  lines.push(
    `if ${location.configFiles.map((file) => `[ -f ${shellQuote(file)} ]`).join(' && ')}; then`,
    `${composeCommand(location)} down --remove-orphans${options.volumes ? ' --volumes' : ''}`,
    `else ${downByLabels(location.name, options.volumes === true)}; fi`,
  );

  // Any other folder was there before, and may hold more than this project.
  if (options.removeDirectory && location.directory === managedComposeDirectory(location.name)) {
    lines.push(`rm -rf -- ${shellQuote(location.directory)}`);
  }

  return lines.join('\n');
}

function guardOf(name: string, { owner, leftOver = [] }: ComposeGuard, exists: boolean): string {
  const owners = [...(owner ? [owner] : []), ...leftOver];

  return owners.length > 0
    ? projectOwnerGuardScript(name, owners, exists)
    : ownedGuardScript({ kind: 'compose', name });
}

const OWNERS_FORMAT = `{{.Label "${CONTAINER_OWNER_LABEL}"}}/{{.Label "${CONTAINER_OWNER_REF_LABEL}"}}`;

function listProjectOwners(name: string): string {
  return `docker ps -a --filter ${shellQuote(`label=com.docker.compose.project=${name}`)} --format '${OWNERS_FORMAT}'`;
}

/** Prints the owner of every container of a project (see {@link parseProjectOwners}). */
export function projectOwnersScript(name: string): string {
  return `set -e; __l=$(${listProjectOwners(name)}); printf '%s\n' "$__l" | sort -u`;
}

/** Null: there are no containers, or some belong to nobody. */
export function parseProjectOwners(lines: readonly string[]): ComposeOwner[] | null {
  const owners = [...new Set(lines.filter(Boolean))].map((line) => {
    const [module = '', ref = '', ...rest] = line.split('/');

    return rest.length === 0 && CONTAINER_OWNER_MODULE_PATTERN.test(module) && CONTAINER_OWNER_REF_PATTERN.test(ref)
      ? { module, ref }
      : null;
  });

  return owners.length > 0 && owners.every((owner) => owner !== null) ? (owners as ComposeOwner[]) : null;
}

/**
 * Guard of an add-on (shell): a name alone proves nothing, the customer may have a project of the same one. Passes only
 * when every container of the project carries one of the owners as labels; `exists`: and there is one.
 * Otherwise exits `CONTAINER_FOREIGN_EXIT_CODE`, with `foreign:all` or `foreign:some` on stderr.
 */
export function projectOwnerGuardScript(name: string, owners: readonly ComposeOwner[], exists: boolean): string {
  if (
    owners.length === 0 ||
    !owners.every(
      ({ module, ref }) => CONTAINER_OWNER_MODULE_PATTERN.test(module) && CONTAINER_OWNER_REF_PATTERN.test(ref),
    )
  ) {
    throw new Error('Invalid compose project owner');
  }

  const own = owners.map(({ module, ref }) => `-e ${shellQuote(`${module}/${ref}`)}`).join(' ');

  return [
    `__l=$(${listProjectOwners(name)}) || exit 1`,
    `__a=$(printf '%s' "$__l" | grep -c '' || true)`,
    `__m=$(printf '%s' "$__l" | grep -cxF ${own} || true)`,
    `if [ "$__m" -ne "$__a" ]${exists ? ' || [ "$__a" -eq 0 ]' : ''}; then if [ "$__m" -eq 0 ]; then echo 'foreign:all' >&2; else echo 'foreign:some' >&2; fi; exit ${CONTAINER_FOREIGN_EXIT_CODE}; fi`,
  ].join('\n');
}

/**
 * Before the first deployment of a project nobody has a record of: nothing that is on the server already may be taken
 * over by its name. Exits `CONTAINER_FOREIGN_EXIT_CODE` and says what is in the way. What the same add-on left behind
 * (data of an application that was removed, a folder) is fine.
 */
export function composeClaimScript(name: string, volumes: readonly string[], guard: ComposeGuard): string {
  const { owner } = guard;
  const directory = shellQuote(managedComposeDirectory(name));
  const taken = (what: string) => `{ echo ${shellQuote(what)} >&2; exit ${CONTAINER_FOREIGN_EXIT_CODE}; }`;
  const label = shellQuote(`{{index .Labels "${CONTAINER_OWNER_LABEL}"}}`);

  return [
    'set -e',
    ...(owner
      ? [
          `__g=$( (${guardOf(name, guard, false)}) 2>&1 ) || case "$__g" in *foreign:some*) ${taken(projectPartlyForeignText(name))};; *foreign:all*) ${taken(projectTakenText(name))};; *) exit 1;; esac`,
          ...volumes.map((volume) => {
            const quoted = shellQuote(volume);

            return `if docker volume inspect ${quoted} >/dev/null 2>&1; then [ "$(docker volume inspect -f ${label} ${quoted})" = ${shellQuote(owner.module)} ] || ${taken(`A volume named ${volume} that does not belong to this application already exists on this host`)}; fi`;
          }),
        ]
      : []),
    `if [ -e ${directory} ] || [ -L ${directory} ]; then`,
    [
      `{ [ -d ${directory} ] && [ -z "$(ls -A ${directory})" ]; }`,
      ...(owner
        ? [`grep -qsF ${shellQuote(`${CONTAINER_OWNER_LABEL}: ${owner.module}`)} ${directory}/compose.yaml`]
        : []),
      taken(
        `The folder ${managedComposeDirectory(name)} already exists on this host and is not empty: move or delete it on the server, or choose another name`,
      ),
    ].join(' || '),
    'fi',
  ].join('\n');
}

export function projectTakenText(name: string): string {
  return `A compose project named ${name} already exists on this host`;
}

export function projectPartlyForeignText(name: string): string {
  return `The compose project ${name} has containers that do not belong to it: remove them on the server first`;
}

/**
 * Takes back the files of a project that is not there (any more). `unchanged`: only when the compose file is the one on
 * stdin (base64), the folder may have been used for something else since.
 */
export function composeForgetScript(name: string, unchanged = false): string {
  const directory = managedComposeDirectory(name);
  const same = unchanged
    ? `IFS= read -r C; printf %s "$C" | base64 -d | cmp -s - ${shellQuote(`${directory}/compose.yaml`)} || exit 0; `
    : '';

  return `${same}rm -f -- ${shellQuote(`${directory}/compose.yaml`)} ${shellQuote(`${directory}/.env`)}; rmdir -- ${shellQuote(directory)} 2>/dev/null || true`;
}

/** Names of the volumes a compose file creates on the server. */
export function composeVolumeNames(text: string, project: string): string[] {
  return Object.entries(asRecord(asRecord(readComposeYaml(text))?.['volumes']) ?? {}).flatMap(([key, raw]) => {
    const volume = asRecord(raw);

    if (volume?.['external']) return [];

    return [typeof volume?.['name'] === 'string' ? volume['name'] : `${project}_${key}`];
  });
}

/**
 * Ownership guard (shell): exits `CONTAINER_OWNED_EXIT_CODE` (owner key on stderr as `owned:<module>`) when the
 * resource carries an ownership label of an add-on. Docker prints `<no value>` for a missing label on some versions;
 * both count as "no owner".
 */
export function ownedGuardScript(
  resource: { kind: 'container' | 'volume' | 'network'; id: string } | { kind: 'compose'; name: string },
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

  return [
    `__o=$(${read})`,
    `case "$__o" in ''|'<no value>') ;; *) printf 'owned:%s\\n' "$__o" >&2; exit ${CONTAINER_OWNED_EXIT_CODE};; esac`,
  ].join('\n');
}

/** Refuses changes to a container a swarm service runs (exit code `CONTAINER_TASK_EXIT_CODE`): Docker replaces it anyway. */
export function swarmTaskGuardScript(containerId: string): string {
  return (
    `case "$(docker inspect -f '{{index .Config.Labels "com.docker.swarm.service.name"}}' ${shellQuote(containerId)} 2>/dev/null || true)" in ` +
    `''|'<no value>') ;; *) exit ${CONTAINER_TASK_EXIT_CODE};; esac`
  );
}

/** Owner module from the stderr of a refused guard (null when the refusal is not an ownership one). */
export function parseOwnedRefusal(stderr: string | undefined): string | null {
  const match = /owned:([a-z][a-z0-9-]{0,63})/.exec(stderr ?? '');

  return match?.[1] ?? null;
}

/** True when a compose file or `.env` sets the ownership labels (reserved for the owning add-on). Throws for files that cannot be checked. */
export function setsOwnershipLabel(text: string): boolean {
  return text.includes(CONTAINER_OWNER_LABEL) || composeLabelKeys(text).some(isReservedLabelKey);
}

export function moduleNetworkText(name: string): string {
  return `The network ${name.slice(0, 80)} belongs to an add-on: names that start with decabill- are reserved`;
}

/**
 * First network with the given prefix that a file of a customer joins or declares. Services of a network answer for each
 * other's names, so nobody but the add-on may put something into its networks.
 */
export function moduleNetworkOf(
  text: string,
  env: ReadonlyArray<readonly [string, string]>,
  prefix: string,
): string | null {
  let document: unknown;

  try {
    document = readComposeYaml(text);
  } catch (error: unknown) {
    if (error instanceof ComposeTooComplexError || error instanceof ComposeTooLargeError) throw error;

    // Docker says what is wrong with it.
    return null;
  }

  const root = asRecord(document);
  const variables = new Map(env);
  const resolved = (name: string) => {
    try {
      return resolveVariables(name, variables).trim();
    } catch {
      return name.trim();
    }
  };
  const names = [
    ...Object.entries(asRecord(root?.['networks']) ?? {}).flatMap(([key, raw]) => {
      const definition = asRecord(raw);

      // The older form is `external: { name: ... }`.
      return [definition?.['name'], asRecord(definition?.['external'])?.['name'], key];
    }),
    ...Object.values(asRecord(root?.['services']) ?? {}).map((service) => asRecord(service)?.['network_mode']),
  ];

  return (
    names
      .filter((name): name is string => typeof name === 'string')
      .map(resolved)
      .find((name) => name.toLowerCase().startsWith(prefix)) ?? null
  );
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
    document = readComposeYaml(text);
  } catch (error: unknown) {
    // Docker may accept what was not read here: never let it pass unchecked.
    if (error instanceof ComposeTooComplexError || error instanceof ComposeTooLargeError) throw error;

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
