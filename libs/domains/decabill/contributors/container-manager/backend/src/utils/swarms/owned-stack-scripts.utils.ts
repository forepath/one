import { base64, shellQuote } from '@forepath/decabill/backend/util-addon-scripts';

import { CONTAINER_OWNER_LABEL, CONTAINER_OWNER_REF_LABEL } from '../../constants/container-manager.constants';
import { SWARM_MODULE_NETWORK_PATTERN } from '../../constants/container-swarm.constants';
import { NO_NEW_PRIVILEGES_HELPER } from '../../constants/no-new-privileges-helper.constants';
import {
  SWARM_NETWORK_IN_USE_EXIT_CODE,
  SWARM_STACK_WAITING_EXIT_CODE,
} from '../../constants/swarm-exit-codes.constants';
import { SWARM_MTU_OPTION } from '../../constants/swarm-tasks.constants';
import type { OwnedStackFile, OwnedStackOptions, StackServiceVolumes } from '../../types/swarm-stacks.types';

import { stackName } from './swarm-script-values.utils';
import { stackDeployScript, stackOwnerLines } from './swarm-stack-scripts.utils';

/** First version of Docker that has the setting for services, and the one of its API. */
const MIN_DOCKER_MAJOR = 25;
const MIN_API_MINOR = 44;
/** Below the time the whole deploy has. */
const HELPER_TIMEOUT_SECONDS = 240;

/** Checks before anything changes, creates the networks, and removes configs of versions before the last one. */
function stackPrepareLines(
  name: string,
  { configs, noNewPrivileges, networks, mtu, owner }: OwnedStackOptions,
): string[] {
  const label = shellQuote(`com.docker.stack.namespace=${stackName(name)}`);
  const ownerLabels = owner
    ? ` --label ${shellQuote(`${CONTAINER_OWNER_LABEL}=${owner.module}`)} --label ${shellQuote(`${CONTAINER_OWNER_REF_LABEL}=${owner.ref}`)}`
    : '';

  return [
    ...(owner ? stackOwnerLines(name, owner) : []),
    ...(noNewPrivileges.length > 0
      ? [
          `command -v python3 >/dev/null || { echo 'python3 is missing on the manager: it is needed to keep no-new-privileges of the services' >&2; exit 1; }`,
          // An older client leaves the setting out without a word, whatever the servers run.
          `docker version --format '{{.Client.APIVersion}}' | awk -F. '{ exit !($1 > 1 || ($1 == 1 && $2 >= ${MIN_API_MINOR})) }' || { echo 'no-new-privileges needs Docker ${MIN_DOCKER_MAJOR} or later: update the docker command on the manager' >&2; exit 1; }`,
          `_dcb_old=$(docker node ls --format '{{.Hostname}} {{.EngineVersion}}' | awk '$2 != "" && $2 + 0 < ${MIN_DOCKER_MAJOR} { print $1 " (" $2 ")" }' | paste -sd, -)`,
          `[ -z "$_dcb_old" ] || { echo "no-new-privileges needs Docker ${MIN_DOCKER_MAJOR} or later on every server of the swarm, update it on: $_dcb_old" >&2; exit 1; }`,
        ]
      : []),
    ...networks.map((network) => {
      const missing = SWARM_MODULE_NETWORK_PATTERN.test(network)
        ? `docker network create --driver overlay --attachable${mtu ? ` --opt ${SWARM_MTU_OPTION}=${mtu}` : ''}${ownerLabels} ${shellQuote(network)} >/dev/null`
        : `{ echo ${shellQuote(`It waits for the network ${network}`)} >&2; exit ${SWARM_STACK_WAITING_EXIT_CODE}; }`;

      return `docker network inspect ${shellQuote(network)} >/dev/null 2>&1 || ${missing}`;
    }),
    // Docker keeps those a service still uses.
    `for _dcb_c in $(docker config ls --filter label=${label} --format '{{.Name}}'); do case ${shellQuote(` ${configs.join(' ')} `)} in *" $_dcb_c "*) ;; *) docker config rm "$_dcb_c" >/dev/null 2>&1 || true;; esac; done`,
  ];
}

/**
 * `docker stack deploy` through the helper, and a look at what Docker has afterwards. A new stack does not keep running
 * without the setting.
 */
function deployLines(name: string, noNewPrivileges: readonly string[], deploy: string): string[] {
  if (noNewPrivileges.length === 0) return [deploy];

  const names = shellQuote(noNewPrivileges.join(' '));
  const stack = shellQuote(stackName(name));

  return [
    `printf %s ${base64(NO_NEW_PRIVILEGES_HELPER)} | base64 -d > "$_dcb_dir/helper"`,
    `_dcb_through() { _dcb_with timeout -k 5 ${HELPER_TIMEOUT_SECONDS} python3 -I "$_dcb_dir/helper" "$_dcb_dir/docker.sock" ${names} docker "$@"; }`,
    `_dcb_had=$(docker service ls -q --filter label=com.docker.stack.namespace=${stack} | head -n 1)`,
    '_dcb_code=0',
    `${deploy.replace('_dcb_docker ', '_dcb_through ')} || _dcb_code=$?`,
    `[ $_dcb_code -eq 0 ] || { [ $_dcb_code -lt 124 ] || echo 'The deployment was interrupted: some services may have the new version already' >&2; exit $_dcb_code; }`,
    `for _dcb_s in ${noNewPrivileges.map(shellQuote).join(' ')}; do docker service inspect --format '{{json .Spec.TaskTemplate.ContainerSpec.Privileges}}' "$_dcb_s" | grep -q '"NoNewPrivileges":true' || { echo "Docker did not take over no-new-privileges for the service $_dcb_s" >&2; [ -n "$_dcb_had" ] || docker stack rm ${stack} >/dev/null 2>&1 || true; exit 1; }; done`,
  ];
}

/** stdin of {@link ownedStackDeployScript}: the stack file, the configs, then one line per variable. */
export function ownedStackDeployInput(
  file: Pick<OwnedStackFile, 'composeYaml' | 'configs'>,
  env: ReadonlyArray<readonly [string, string]>,
): string {
  return [
    base64(file.composeYaml),
    ...file.configs.map(({ content }) => base64(content)),
    ...env.map(([key, value]) => `${key} ${base64(value)}`),
    '',
    '',
  ].join('\n');
}

export function ownedStackDeployScript(
  name: string,
  services: readonly StackServiceVolumes[],
  options: OwnedStackOptions,
): string {
  return stackDeployScript(name, services, {
    files: options.configs.length,
    prepare: stackPrepareLines(name, options),
    deploy: (command) => deployLines(name, options.noNewPrivileges, command),
  });
}

/** Removes a network of an add-on; fine when there is none. */
export function swarmNetworkRemoveScript(network: string): string {
  if (!SWARM_MODULE_NETWORK_PATTERN.test(network)) throw new Error('Not a network of an add-on');

  return [
    `_dcb_n=$(docker network ls -q --no-trunc --filter ${shellQuote(`name=^${network}$`)}) || exit 1`,
    '[ -n "$_dcb_n" ] || exit 0',
    // Only what an add-on created.
    `[ -n "$(docker network inspect --format '{{with .Labels}}{{index . "${CONTAINER_OWNER_LABEL}"}}{{end}}' "$_dcb_n")" ] || exit 0`,
    `docker network rm "$_dcb_n" >/dev/null 2>&1 || exit ${SWARM_NETWORK_IN_USE_EXIT_CODE}`,
  ].join('\n');
}

/** Node id and container id of a running task of the service. */
export function swarmTaskContainerScript(service: string): string {
  return [
    `T=$(docker service ps --filter desired-state=running --no-trunc --format '{{.ID}} {{.CurrentState}}' ${shellQuote(service)} | sed -n 's/ Running.*$//p' | head -n 1)`,
    '[ -n "$T" ] || exit 1',
    `docker inspect --type task --format '{{.NodeID}} {{.Status.ContainerStatus.ContainerID}}' "$T"`,
  ].join('\n');
}
