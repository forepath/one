import {
  SWARM_MANAGEMENT_PORT,
  SWARM_MARKER_FILE,
  SWARM_RECOVERY_CONTAINERS_FILE,
  SWARM_RECOVERY_FILE,
} from '../../constants/container-swarm.constants';
import {
  SWARM_RECOVER_NO_MANAGER_EXIT_CODE,
  SWARM_RECOVER_NOT_STARTED_EXIT_CODE,
  SWARM_RECOVER_PENDING_EXIT_CODE,
  SWARM_RECOVER_WORKING_EXIT_CODE,
} from '../../constants/swarm-exit-codes.constants';
import { LEADER_LINE, SWARM_DOCKER_NOT_RESTARTED } from '../../constants/swarm-scripts.constants';
import { SWARM_ID_PATTERN } from '../../constants/swarm-tasks.constants';

import { address, objectId } from './swarm-script-values.utils';

/** Seconds a manager gets to find a leader before its majority counts as lost (an election takes a few). */
const LEADER_WAIT_S = 15;
/** Docker waits for its containers to stop, systemd ends it after 90 seconds. */
const DOCKER_RESTART_S = 150;
/** `_dcb_wait_leader`: waits for a leader for a minute. */
const WAIT_LEADER_LINE = `_dcb_wait_leader() { E=$(($(date +%s) + 60)); until _dcb_leader; do [ $(date +%s) -lt $E ] || { echo 'The manager did not start the swarm yet' >&2; exit ${SWARM_RECOVER_PENDING_EXIT_CODE}; }; sleep 1; done; }`;
/**
 * Docker never tells the new swarm about the connections that survive the start on this server: single containers in
 * overlay networks (web gateways), and its own ones for published ports and service addresses. No other server could
 * answer them, and only a restart of Docker announces all of them. It comes before the others join and before the
 * services are back, so those stop only once. Containers that ran are started again, whatever their restart policy.
 * Stopped in between, the next run goes on: the start time tells whether Docker was restarted.
 */
const RESTART_DOCKER_LINES = [
  `read -r R P < ${SWARM_RECOVERY_FILE}`,
  'if [ "$P" != restarted ]; then',
  '_dcb_started() { systemctl show docker.service -p ExecMainStartTimestampMonotonic; }',
  `[ -s ${SWARM_RECOVERY_CONTAINERS_FILE} ] || { { _dcb_started; docker ps --no-trunc --format '{{.ID}} {{.Label "com.docker.swarm.task.id"}}' | sed -n 's/ *$//; / /!p'; } > ${SWARM_RECOVERY_CONTAINERS_FILE}.new && mv -f ${SWARM_RECOVERY_CONTAINERS_FILE}.new ${SWARM_RECOVERY_CONTAINERS_FILE}; } || exit ${SWARM_RECOVER_PENDING_EXIT_CODE}`,
  `read -r B < ${SWARM_RECOVERY_CONTAINERS_FILE}`,
  // The swarm itself works: it is not given up because of this.
  `[ "$B" != "$(_dcb_started)" ] || timeout ${DOCKER_RESTART_S} systemctl restart docker.service >&2 || true`,
  '_dcb_wait_leader',
  `[ "$B" != "$(_dcb_started)" ] || echo ${SWARM_DOCKER_NOT_RESTARTED}`,
  `sed 1d ${SWARM_RECOVERY_CONTAINERS_FILE} | while read -r C; do [ "$(docker inspect --format '{{.State.Running}}' "$C" 2>/dev/null)" != false ] || docker start "$C" >/dev/null </dev/null || true; done`,
  `echo "$R restarted" > ${SWARM_RECOVERY_FILE}`,
  `rm -f ${SWARM_RECOVERY_CONTAINERS_FILE}`,
  'fi',
];
/** Nodes that are not back after this time are reported like in normal operation. */
const RECONNECT_WAIT_S = 90;

/**
 * Starts the swarm again with this manager as the only one; services, secrets, networks and labels stay. Safe to
 * repeat: a run that was interrupted goes on. Other former managers stay in the list of Docker until they have left:
 * removing them first would only keep them from noticing that they are no managers any more, and two of three could go
 * on as a swarm of their own. `run`: the same for every try of one recovery. `start`: false only goes on with what this
 * run has begun, because the other managers can decide without it.
 */
export function swarmRecoverScript(input: {
  swarmId: string;
  nodeId: string;
  address: string;
  run: number;
  start: boolean;
}): string {
  if (!SWARM_ID_PATTERN.test(input.swarmId)) throw new Error('Invalid swarm id');

  if (!Number.isSafeInteger(input.run)) throw new Error('Invalid run');

  const ip = address(input.address);
  const id = objectId(input.nodeId);

  return [
    LEADER_LINE,
    WAIT_LEADER_LINE,
    // Managers with a vote: after the start only this one.
    `_dcb_votes() { docker node inspect $(docker node ls -q) --format '{{if .ManagerStatus}}{{.ID}}{{end}}' | grep -c .; }`,
    'M= N=',
    `[ ! -f ${SWARM_MARKER_FILE} ] || read -r M N < ${SWARM_MARKER_FILE}`,
    `R= P=; [ ! -f ${SWARM_RECOVERY_FILE} ] || read -r R P < ${SWARM_RECOVERY_FILE}`,
    // Docker may be starting: what was begun before is not known then.
    `S=$(docker info --format '{{.Swarm.ControlAvailable}} {{.Swarm.NodeID}}') || exit ${SWARM_RECOVER_PENDING_EXIT_CODE}`,
    `[ "$M" = ${input.swarmId} ] && [ "$S" = 'true ${id}' ] || { echo 'The server is no manager of the swarm any more' >&2; exit ${SWARM_RECOVER_NO_MANAGER_EXIT_CODE}; }`,
    `E=$(($(date +%s) + ${LEADER_WAIT_S})); L=no`,
    'while :; do if _dcb_leader; then L=yes; break; fi; [ $(date +%s) -lt $E ] || break; sleep 1; done',
    `D=no; case "$R $P" in '${input.run} started' | '${input.run} restarted') D=yes;; esac`,
    'if [ $L = yes ]; then',
    `[ $D = yes ] || { [ -n "$R" ] && [ "$(_dcb_votes)" = 1 ]; } || { rm -f ${SWARM_RECOVERY_FILE}; echo 'The managers have a majority again' >&2; exit ${SWARM_RECOVER_WORKING_EXIT_CODE}; }`,
    'else',
    'if [ $D = no ]; then',
    ...(input.start
      ? [
          `rm -f ${SWARM_RECOVERY_CONTAINERS_FILE}; echo '${input.run} starting' > ${SWARM_RECOVERY_FILE} || exit 1`,
          // Docker names an error also when it has done it after all.
          `docker swarm init --force-new-cluster --advertise-addr ${ip} --listen-addr ${ip}:${SWARM_MANAGEMENT_PORT} --data-path-addr ${ip} >/dev/null || { sleep 5; _dcb_leader || { rm -f ${SWARM_RECOVERY_FILE}; exit 1; }; }`,
          `echo '${input.run} started' > ${SWARM_RECOVERY_FILE}`,
        ]
      : [
          `[ "$R" != ${input.run} ] || exit ${SWARM_RECOVER_PENDING_EXIT_CODE}`,
          `exit ${SWARM_RECOVER_NOT_STARTED_EXIT_CODE}`,
        ]),
    'fi',
    '_dcb_wait_leader',
    'fi',
    ...RESTART_DOCKER_LINES,
    'echo recovered',
  ].join('\n');
}

/**
 * On the manager that was started again: waits until the given nodes have found it. Docker counts each of them as lost
 * until then, so the first look could report healthy servers. Ready twice in a row, as some change back once more.
 */
export function swarmReconnectScript(nodeIds: readonly string[]): string {
  const ids = nodeIds.map(objectId);

  return [
    `E=$(($(date +%s) + ${RECONNECT_WAIT_S})); K=0`,
    'while [ $(date +%s) -lt $E ]; do',
    '  sleep 3',
    `  N=$(timeout 10 docker node inspect ${ids.join(' ')} --format '{{.Status.State}}' 2>/dev/null | grep -cx ready)`,
    `  if [ "$N" = ${ids.length} ]; then K=$((K + 1)); else K=0; fi`,
    '  [ $K -lt 2 ] || break',
    'done',
  ].join('\n');
}
