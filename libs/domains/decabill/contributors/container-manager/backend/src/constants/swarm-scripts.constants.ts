import { forgottenLines, gaveUpLines } from '../utils/swarms/swarm-guard-scripts.utils';
import { stackInputLines } from '../utils/swarms/swarm-stack-scripts.utils';

import { SWARM_MARKER_FILE, SWARM_RECOVERY_CONTAINERS_FILE, SWARM_RECOVERY_FILE } from './container-swarm.constants';
import { SWARM_STACK_INVALID_EXIT_CODE, SWARM_STILL_MANAGER_EXIT_CODE } from './swarm-exit-codes.constants';

/** Everything a server is checked for before it joins. */
export const SWARM_PROBE_SCRIPT = [
  'command -v docker >/dev/null 2>&1 || exit 127',
  `echo '@@info'; docker info --format '{{json .}}' 2>/dev/null || exit 4`,
  `echo '@@marker'; cat ${SWARM_MARKER_FILE} 2>/dev/null; echo`,
  `echo '@@networks'; docker network inspect $(docker network ls -q) --format '{{.Scope}} {{range .IPAM.Config}}{{.Subnet}} {{end}}' 2>/dev/null`,
  `echo '@@routes'; ip -4 route show 2>/dev/null | awk '{print $1}'`,
  `echo '@@ports'; ss -Hlntu 2>/dev/null | awk '{print $1, $5}'`,
].join('\n');

/** Starts the services again that Swarm forgot ({@link forgottenLines}); one that cannot be updated stops no other. */
export const SWARM_START_FORGOTTEN_SCRIPT = [
  ...forgottenLines(),
  `for _dcb_f in $(_dcb_forgotten); do docker service update --detach --force "$_dcb_f" >/dev/null || true; done`,
].join('\n');

/** State of nodes and tasks, read on a manager. Fails while the managers have no majority. */
export const SWARM_STATE_SCRIPT = [
  'set -e',
  'N=$(docker node ls -q)',
  `echo '@@nodes'; docker node inspect $N --format '{{json .}}'`,
  `echo '@@tasks'; for n in $N; do echo "$n $(docker node ps "$n" --filter desired-state=running -q 2>/dev/null | wc -l)"; done`,
  'S=$(docker service ls -q)',
  `echo '@@ports'; [ -z "$S" ] || docker service inspect $S --format '{{json .Endpoint.Ports}}'`,
  `echo '@@stacks'; [ -z "$S" ] || docker service inspect $S --format '{{index .Spec.Labels "com.docker.stack.namespace"}}' | sort -u`,
  ...gaveUpLines(),
  `echo '@@stopped'; _dcb_gave_up $S`,
  ...forgottenLines(),
  `echo '@@forgotten'; _dcb_forgotten`,
].join('\n');

/** `_dcb_leader`: a leader is known, so the managers have a majority. */
export const LEADER_LINE = '_dcb_leader() { timeout 10 docker node ls >/dev/null 2>&1; }';

/** What the host says about its swarm, also without a majority ({@link parseSwarmHostStatus}). */
export const SWARM_HOST_STATUS_SCRIPT = [
  'command -v docker >/dev/null 2>&1 || exit 127',
  `S=$(docker info --format '{{json .Swarm}}' 2>/dev/null) || exit 4`,
  LEADER_LINE,
  `echo '@@swarm'; printf '%s\\n' "$S"`,
  `echo '@@marker'; cat ${SWARM_MARKER_FILE} 2>/dev/null; echo`,
  `echo '@@leader'; case "$S" in *'"ControlAvailable":true'*) if _dcb_leader; then echo yes; fi;; esac`,
].join('\n');

/** Printed by {@link swarmRecoverScript}: other servers do not reach what kept running on this one. */
export const SWARM_DOCKER_NOT_RESTARTED = 'docker-not-restarted';

/** The progress note of {@link swarmRecoverScript} is not needed any more. */
export const SWARM_RECOVERED_SCRIPT = `rm -f ${SWARM_RECOVERY_FILE} ${SWARM_RECOVERY_CONTAINERS_FILE}`;

/**
 * On the demoted server: waits until Docker has stopped its manager. Switched off before that, it would come back with
 * the certificate of a manager and take part in the votes once more. 4: Docker does not answer.
 */
export const SWARM_DEMOTED_SCRIPT = `i=0; while :; do S=$(docker info --format '{{.Swarm.ControlAvailable}}' 2>/dev/null); [ "$S" = false ] && exit 0; i=$((i+1)); [ $i -lt 20 ] || { [ -n "$S" ] || exit 4; exit ${SWARM_STILL_MANAGER_EXIT_CODE}; }; sleep 1; done`;

/** Replaces both join tokens, so those a removed server knew are worthless. */
export const SWARM_ROTATE_TOKENS_SCRIPT = [
  'set -e',
  'docker swarm join-token --rotate -q worker >/dev/null',
  'docker swarm join-token --rotate -q manager >/dev/null',
].join('\n');

/** Prints the file as Docker resolves it, with the values of all variables (sensitive). */
export const SWARM_STACK_CONFIG_SCRIPT = [
  ...stackInputLines(),
  `_dcb_docker stack config -c "$_dcb_file" || exit ${SWARM_STACK_INVALID_EXIT_CODE}`,
].join('\n');

/** Id, name and stack of every service (ids as containers have them in their labels). */
export const SWARM_SERVICE_NAMES_SCRIPT = `docker service ls -q | xargs -r docker service inspect --format '{{.ID}} {{.Spec.Name}} {{index .Spec.Labels "com.docker.stack.namespace"}}'`;

export const SWARM_SERVICES_SCRIPT = [
  'set -e',
  'S=$(docker service ls -q)',
  `echo '@@services'; [ -z "$S" ] || docker service inspect $S --format '{{json .}}'`,
  `echo '@@tasks'; [ -z "$S" ] || docker service ps $S --no-trunc --format '{{json .}}'`,
  `echo '@@nodes'; docker node ls --format '{{json .}}'`,
].join('\n');
