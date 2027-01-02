import { base64, shellQuote } from '@forepath/decabill/backend/util-addon-scripts';

import { CONTAINER_OWNER_LABEL, CONTAINER_OWNER_REF_LABEL } from '../../constants/container-manager.constants';
import { SWARM_VOLUMES_DIR } from '../../constants/container-swarm-volumes.constants';
import {
  SWARM_STACK_FOREIGN_EXIT_CODE,
  SWARM_STACK_INVALID_EXIT_CODE,
  SWARM_STACK_PARTLY_FOREIGN_EXIT_CODE,
  SWARM_STACK_STOPPING_EXIT_CODE,
  SWARM_STACK_WAITING_EXIT_CODE,
} from '../../constants/swarm-exit-codes.constants';
import { LIVE_TASK_STATES } from '../../constants/swarm-tasks.constants';
import type { OwnedStackDeploy, StackServiceVolumes } from '../../types/swarm-stacks.types';

import { gaveUpLines } from './swarm-guard-scripts.utils';
import { integer, stackName } from './swarm-script-values.utils';

/** How long old services with local data may take to stop. */
const STOP_OLD_SERVICES_SECONDS = 180;
/** Exports the variables that follow; `x` keeps line breaks at the end of a value. */
const ENV_LOOP = `while IFS=' ' read -r _dcb_k _dcb_v && [ -n "$_dcb_k" ]; do _dcb_v=$(printf %s "$_dcb_v" | base64 -d; echo x); export "$_dcb_k=\${_dcb_v%x}" || exit 1; done <<_DCB_ENV`;

/**
 * A service that has a volume it does not have in the new file (it was renamed or removed, or the volume now belongs to
 * another service) is stopped before anything new starts: Docker would let both write to the volume for a while.
 */
function stopOldServicesLines(stack: string, services: readonly StackServiceVolumes[]): string[] {
  const kept = services.map(({ service, volumeIds }) => [`${stack}_${service}`, ...volumeIds].join(' ')).join('\n');

  return [
    `_dcb_kept=$(printf %s ${base64(kept)} | base64 -d)`,
    '_dcb_stop=',
    `for _dcb_s in $(docker service ls -q --filter label=com.docker.stack.namespace=${shellQuote(stackName(stack))}); do`,
    `_dcb_has=$(docker service inspect --format '{{json .Spec.TaskTemplate.ContainerSpec.Mounts}}' "$_dcb_s" | grep -oE '${SWARM_VOLUMES_DIR}/[0-9a-f-]{36}/' | sort -u)`,
    '[ -n "$_dcb_has" ] || continue',
    `_dcb_name=$(docker service inspect --format '{{.Spec.Name}}' "$_dcb_s")`,
    `_dcb_new=" $(printf '%s\\n' "$_dcb_kept" | awk -v n="$_dcb_name" '$1 == n { $1 = ""; print }') "`,
    '_dcb_lost=',
    `for _dcb_i in $_dcb_has; do _dcb_i=\${_dcb_i%/}; case "$_dcb_new" in *" \${_dcb_i##*/} "*) ;; *) _dcb_lost=1;; esac; done`,
    '[ -n "$_dcb_lost" ] || continue',
    `docker service update --detach --constraint-add 'node.id==none' "$_dcb_s" >/dev/null`,
    '_dcb_stop="$_dcb_stop $_dcb_s"',
    'done',
    '_dcb_i=0',
    `for _dcb_s in $_dcb_stop; do while docker service ps --format '{{.CurrentState}}' "$_dcb_s" | grep -qE '^(${LIVE_TASK_STATES})'; do _dcb_i=$((_dcb_i+1)); [ $_dcb_i -lt ${STOP_OLD_SERVICES_SECONDS} ] || { echo "The service $(docker service inspect --format '{{.Spec.Name}}' "$_dcb_s") does not stop and still uses its volume" >&2; exit 1; }; sleep 1; done; done`,
    `for _dcb_s in $_dcb_stop; do _dcb_name=$(docker service inspect --format '{{.Spec.Name}}' "$_dcb_s"); printf '%s\\n' "$_dcb_kept" | cut -d' ' -f1 | grep -qxF "$_dcb_name" || docker service rm "$_dcb_s" >/dev/null; done`,
  ];
}

/** Folders of deployments that were killed are removed after this time. */
const STALE_FOLDER_MINUTES = 60;
/** Well below the time a deployment has. */
const LOCK_WAIT_SECONDS = 30;

/** As {@link stackInputLines}, with a folder (`$_dcb_dir`) for the stack file and its configs. */
function ownedInputLines(name: string, files: number): string[] {
  const folder = `"\${TMPDIR:-/tmp}"/dcb-stack.${stackName(name)}`;

  return [
    'set -e',
    'umask 077',
    // A deployment that was killed leaves its `docker stack deploy` behind for a while. Everything it started holds the
    // lock as well, so an older file never wins over a newer one.
    'if command -v flock >/dev/null; then',
    `exec 9>/run/dcb-stack-${stackName(name)}.lock`,
    `_dcb_i=0; until flock -n 9; do _dcb_i=$((_dcb_i+1)); [ $_dcb_i -lt ${LOCK_WAIT_SECONDS} ] || { echo 'An earlier deployment of the stack is still running' >&2; exit ${SWARM_STACK_WAITING_EXIT_CODE}; }; sleep 1; done`,
    // Nobody uses them any more.
    `rm -rf ${folder}.* 2>/dev/null || true`,
    'fi',
    `find "\${TMPDIR:-/tmp}" -maxdepth 1 -type d -name 'dcb-stack.*' -user "$(id -u)" -mmin +${STALE_FOLDER_MINUTES} -exec rm -rf {} + 2>/dev/null || true`,
    `_dcb_dir=$(mktemp -d ${folder}.XXXXXXXX)`,
    `trap 'rm -rf "$_dcb_dir"' EXIT`,
    `trap 'exit 130' HUP INT TERM`,
    '_dcb_file=$_dcb_dir/stack.yaml',
    'IFS= read -r _dcb_text',
    `printf %s "$_dcb_text" | base64 -d > "$_dcb_file"`,
    `_dcb_i=0; while [ $_dcb_i -lt ${integer(files, 0, 1000)} ]; do IFS= read -r _dcb_text; printf %s "$_dcb_text" | base64 -d > "$_dcb_dir/c$_dcb_i"; _dcb_i=$((_dcb_i+1)); done`,
    '_dcb_env=$(cat)',
    '_dcb_with() { (',
    ENV_LOOP,
    '$_dcb_env',
    '_DCB_ENV',
    'exec "$@"',
    ') }',
    '_dcb_docker() { _dcb_with docker "$@"; }',
  ];
}

/** stdin of {@link swarmStackDeployScript}: the file, then one line per variable (`KEY <base64 value>`). */
export function swarmStackDeployInput(files: { composeYaml: string; env: ReadonlyArray<[string, string]> }): string {
  return [base64(files.composeYaml), ...files.env.map(([key, value]) => `${key} ${base64(value)}`), '', ''].join('\n');
}

/**
 * Reads what {@link swarmStackDeployInput} wrote: the file in `$_dcb_file`; `_dcb_docker` runs Docker with the variables
 * in its environment. Only that command sees them, so none can replace a value of the script.
 */
export function stackInputLines(): string[] {
  return [
    'set -e',
    'umask 077',
    '_dcb_file=$(mktemp)',
    `trap 'rm -f "$_dcb_file"' EXIT`,
    'IFS= read -r _dcb_text',
    `printf %s "$_dcb_text" | base64 -d > "$_dcb_file"`,
    '_dcb_env=$(cat)',
    '_dcb_docker() { (',
    ENV_LOOP,
    '$_dcb_env',
    '_DCB_ENV',
    'exec docker "$@"',
    ') }',
  ];
}

/**
 * `docker stack deploy` with the variables of the `.env` in the environment (Docker does not read the file itself).
 * Validated first; services that are no longer in the file are removed.
 */
export function swarmStackDeployScript(name: string, services: readonly StackServiceVolumes[]): string {
  return stackDeployScript(name, services);
}

export function stackDeployScript(
  name: string,
  services: readonly StackServiceVolumes[],
  owned?: OwnedStackDeploy,
): string {
  const quoted = shellQuote(stackName(name));
  const deploy = `_dcb_docker stack deploy --detach=true --prune --with-registry-auth -c "$_dcb_file" ${quoted} >/dev/null`;

  return [
    ...(owned ? ownedInputLines(name, owned.files) : stackInputLines()),
    `_dcb_docker stack config -c "$_dcb_file" >/dev/null || exit ${SWARM_STACK_INVALID_EXIT_CODE}`,
    ...(owned?.prepare ?? []),
    ...gaveUpLines(),
    `_dcb_stopped=$(_dcb_gave_up $(docker service ls -q --filter label=com.docker.stack.namespace=${quoted}))`,
    ...stopOldServicesLines(name, services),
    ...(owned?.deploy(deploy) ?? [deploy]),
    // An unchanged service that gave up would stay stopped.
    `for _dcb_s in $_dcb_stopped; do docker service update --detach --force "$_dcb_s" >/dev/null 2>&1 || true; done`,
  ].join('\n');
}

/** Prints `taken` when something in the swarm has the name of the stack already, otherwise `free`. */
export function swarmStackNameScript(name: string): string {
  const quoted = shellQuote(stackName(name));

  return [
    `_dcb_l=$(docker stack ls --format '{{.Name}}') || exit 1`,
    `_dcb_s=$(docker service ls -q --filter label=com.docker.stack.namespace=${quoted}) || exit 1`,
    `if printf '%s\\n' "$_dcb_l" | grep -qxF ${quoted} || [ -n "$_dcb_s" ]; then echo taken; else echo free; fi`,
  ].join('\n');
}

/**
 * Lines that end the script when a service of the stack does not belong to the add-on: with
 * {@link SWARM_STACK_FOREIGN_EXIT_CODE} when none does (a stack of the same name was put in its place by hand), with
 * {@link SWARM_STACK_PARTLY_FOREIGN_EXIT_CODE} when others do.
 */
export function stackOwnerLines(name: string, owner: { module: string; ref: string }): string[] {
  const labels = `{{index .Spec.Labels "${CONTAINER_OWNER_LABEL}"}}/{{index .Spec.Labels "${CONTAINER_OWNER_REF_LABEL}"}}`;
  const own = shellQuote(`${owner.module}/${owner.ref}`);
  const refuse = (text: string, code: number): string => `{ echo ${shellQuote(text)} >&2; exit ${code}; }`;

  return [
    `_dcb_l=$(docker service ls -q --filter label=com.docker.stack.namespace=${shellQuote(stackName(name))}) || exit 1`,
    `[ -z "$_dcb_l" ] || { _dcb_s=$(docker service inspect --format ${shellQuote(labels)} $_dcb_l) || exit 1; if printf '%s\\n' "$_dcb_s" | grep -qvxF ${own}; then printf '%s\\n' "$_dcb_s" | grep -qxF ${own} || ${refuse(`A stack named ${stackName(name)} that does not belong to this application runs in the swarm: remove it there first`, SWARM_STACK_FOREIGN_EXIT_CODE)}; ${refuse(`The stack ${stackName(name)} has services that do not belong to it: remove them in the swarm first`, SWARM_STACK_PARTLY_FOREIGN_EXIT_CODE)}; fi; }`,
  ];
}

/**
 * Removes a stack; volumes stay on the servers. Docker does not wait for the containers: until the last one on a server
 * that answers has stopped, the script ends with {@link SWARM_STACK_STOPPING_EXIT_CODE} and is repeated.
 */
export function swarmStackRemoveScript(name: string, owner?: { module: string; ref: string } | null): string {
  const quoted = shellQuote(stackName(name));

  return [
    ...(owner ? stackOwnerLines(name, owner) : []),
    `if docker stack ls --format '{{.Name}}' | grep -qxF ${quoted}; then docker stack rm ${quoted} >/dev/null || exit 1; fi`,
    `N=$(docker node ls --format '{{.ID}} {{.Status}}' | sed -n 's/ Ready$//p')`,
    `for T in $(docker stack ps --no-trunc --no-resolve --format '{{.Node}} {{.CurrentState}}' ${quoted} 2>/dev/null | grep -E '^[^ ]+ (${LIVE_TASK_STATES})( |$)' | cut -d' ' -f1); do`,
    `printf '%s\\n' "$N" | grep -qxF "$T" && exit ${SWARM_STACK_STOPPING_EXIT_CODE}`,
    'done',
    'exit 0',
  ].join('\n');
}

/** Restarts the services of a stack that keep running; one-time services would do their work again. */
export function swarmStackRestartScript(stack: string, owner: { module: string; ref: string }): string {
  const label = shellQuote(`label=com.docker.stack.namespace=${stackName(stack)}`);

  return [
    ...stackOwnerLines(stack, owner),
    'set -e',
    `for S in $(docker service ls -q --filter ${label} --filter mode=replicated) $(docker service ls -q --filter ${label} --filter mode=global); do`,
    '  docker service update --detach --force "$S" >/dev/null',
    'done',
  ].join('\n');
}
