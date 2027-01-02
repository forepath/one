import { base64, shellQuote } from '@forepath/decabill/backend/util-addon-scripts';

import { COMPOSE_FILE_MAX_BYTES } from '../../constants/compose-files.constants';
import { COMPOSE_INVALID_EXIT_CODE, ENV_FILE_MAX_BYTES } from '../../constants/compose-projects.constants';
import { CONTAINER_FOREIGN_EXIT_CODE, CONTAINER_OWNER_LABEL } from '../../constants/container-manager.constants';
import type { ComposeDeployOptions, ComposeGuard, ComposeLocation } from '../../types/compose-projects.types';

import { asRecord } from './compose-labels.utils';
import { composeCommand, managedComposeDirectory } from './compose-projects.utils';
import { readComposeYaml } from './compose-yaml.utils';
import {
  ownedGuardScript,
  projectOwnerGuardScript,
  projectPartlyForeignText,
  projectTakenText,
} from './project-owner-scripts.utils';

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

function guardOf(name: string, { owner, leftOver = [] }: ComposeGuard, exists: boolean): string {
  const owners = [...(owner ? [owner] : []), ...leftOver];

  return owners.length > 0
    ? projectOwnerGuardScript(name, owners, exists)
    : ownedGuardScript({ kind: 'compose', name });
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
  const decode = (marker: string): string => {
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

/**
 * Before the first deployment of a project nobody has a record of: nothing that is on the server already may be taken
 * over by its name. Exits `CONTAINER_FOREIGN_EXIT_CODE` and says what is in the way. What the same add-on left behind
 * (data of an application that was removed, a folder) is fine.
 */
export function composeClaimScript(name: string, volumes: readonly string[], guard: ComposeGuard): string {
  const { owner } = guard;
  const directory = shellQuote(managedComposeDirectory(name));
  const taken = (what: string): string => `{ echo ${shellQuote(what)} >&2; exit ${CONTAINER_FOREIGN_EXIT_CODE}; }`;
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
