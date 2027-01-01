/**
 * Shell scripts of the Docker swarm (pure; exported for tests). They run as root on the customers' servers through the
 * node agent or SSH. Every value is checked and quoted; secrets (join token, `.env` values) only travel on stdin.
 */
import { isIPv4 } from 'node:net';

import { CONTAINER_OWNER_LABEL, CONTAINER_OWNER_REF_LABEL } from '../constants/container-manager.constants';
import { SWARM_VOLUME_GUARD_UNIT, SWARM_VOLUMES_DIR } from '../constants/container-swarm-volumes.constants';
import {
  SWARM_DATA_PORT,
  SWARM_DEFAULT_NETWORK,
  SWARM_GUARD_FILE,
  SWARM_GUARD_TABLE,
  SWARM_GUARD_UNIT,
  SWARM_HOST_DIR,
  SWARM_MANAGEMENT_PORT,
  SWARM_MARKER_FILE,
  SWARM_OBJECT_ID_PATTERN,
  SWARM_OVERLAY_OVERHEAD,
  SWARM_RECOVERY_CONTAINERS_FILE,
  SWARM_RECOVERY_FILE,
  SWARM_SUBNET_PREFIX,
  type SwarmAvailability,
  type SwarmRole,
} from '../constants/container-swarm.constants';

import { isComposeProjectName, shellQuote } from './container-manager-compose.utils';

/** The host is in a swarm already (init and join refuse to touch it). */
export const SWARM_EXISTS_EXIT_CODE = 43;
/** The stack file is not valid; nothing was deployed. */
export const SWARM_STACK_INVALID_EXIT_CODE = 3;
/** Containers of a removed stack still stop. */
export const SWARM_STACK_STOPPING_EXIT_CODE = 44;

/** A network of another stack that the stack needs does not exist (yet); nothing was changed. */
export const SWARM_STACK_WAITING_EXIT_CODE = 46;
/** Exit code: what has the name of the stack does not belong to the add-on. */
export const SWARM_STACK_FOREIGN_EXIT_CODE = 48;
/** Exit code of the same scripts when only some services belong to somebody else: the stack is still there. */
export const SWARM_STACK_PARTLY_FOREIGN_EXIT_CODE = 49;

/** Nothing to recover: the managers have a majority (again). */
export const SWARM_RECOVER_WORKING_EXIT_CODE = 50;
/** The server cannot recover the swarm: it is no manager of it (any more). */
export const SWARM_RECOVER_NO_MANAGER_EXIT_CODE = 51;
/** Docker has not stopped the manager of a demoted server yet. */
export const SWARM_STILL_MANAGER_EXIT_CODE = 52;
/** Exit code of {@link swarmRecoverScript} when Docker may have started the swarm again, but has no leader yet. */
export const SWARM_RECOVER_PENDING_EXIT_CODE = 54;
/** Exit code of {@link swarmRecoverScript} when it was not to start the swarm and nothing was changed. */
export const SWARM_RECOVER_NOT_STARTED_EXIT_CODE = 55;
/** A former manager has given up what it knew, or takes part in the recovered swarm already. */
export const SWARM_TAKEN_BACK_EXIT_CODE = 53;

/** How long old services with local data may take to stop. */
const STOP_OLD_SERVICES_SECONDS = 180;
/** States of a task whose container runs or may start. */
const LIVE_TASK_STATES = 'Assigned|Accepted|Preparing|Ready|Starting|Running';

export const SWARM_MTU_OPTION = 'com.docker.network.driver.mtu';
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function address(value: string): string {
  if (!isIPv4(value)) throw new Error('Invalid node address');

  return value;
}

function objectId(value: string): string {
  if (!SWARM_OBJECT_ID_PATTERN.test(value)) throw new Error('Invalid swarm object id');

  return value;
}

export function stackName(value: string): string {
  if (!isComposeProjectName(value)) throw new Error('Invalid stack name');

  return value;
}

function integer(value: number, min: number, max: number): number {
  if (!Number.isInteger(value) || value < min || value > max) throw new Error('Number out of range');

  return value;
}

function cidr(value: string): string {
  if (!/^\d{1,3}(\.\d{1,3}){3}\/\d{1,2}$/.test(value)) throw new Error('Invalid address pool');

  return value;
}

/** Everything a server is checked for before it joins. */
export const SWARM_PROBE_SCRIPT = [
  'command -v docker >/dev/null 2>&1 || exit 127',
  `echo '@@info'; docker info --format '{{json .}}' 2>/dev/null || exit 4`,
  `echo '@@marker'; cat ${SWARM_MARKER_FILE} 2>/dev/null; echo`,
  `echo '@@networks'; docker network inspect $(docker network ls -q) --format '{{.Scope}} {{range .IPAM.Config}}{{.Subnet}} {{end}}' 2>/dev/null`,
  `echo '@@routes'; ip -4 route show 2>/dev/null | awk '{print $1}'`,
  `echo '@@ports'; ss -Hlntu 2>/dev/null | awk '{print $1, $5}'`,
].join('\n');

/**
 * Docker listens for overlay traffic on every address of the server and does not authenticate it: outside the
 * Interconnect interfaces the port is closed, also after a reboot and without an active firewall.
 */
function guardLines(): string[] {
  const table = [
    `table inet ${SWARM_GUARD_TABLE} {}`,
    `delete table inet ${SWARM_GUARD_TABLE}`,
    `table inet ${SWARM_GUARD_TABLE} {`,
    '  chain input {',
    '    type filter hook input priority 9; policy accept;',
    // No wildcard in a set: nftables 1.0.2 (Ubuntu 22.04) refuses it.
    '    iifname "dic-*" accept',
    '    iifname "lo" accept',
    `    udp dport ${SWARM_DATA_PORT} drop`,
    '  }',
    '}',
  ];
  const unit = [
    '[Unit]',
    'Description=Closes the Docker swarm data port outside Interconnect',
    'Before=docker.service',
    'After=nftables.service',
    '[Service]',
    'Type=oneshot',
    'RemainAfterExit=yes',
    `ExecStart=/usr/bin/env nft -f ${SWARM_GUARD_FILE}`,
    '[Install]',
    'WantedBy=multi-user.target',
  ];

  return [
    'if command -v nft >/dev/null 2>&1; then',
    `cat > ${SWARM_GUARD_FILE} <<'DECABILL_EOF'`,
    ...table,
    'DECABILL_EOF',
    `nft -f ${SWARM_GUARD_FILE}`,
    'if command -v systemctl >/dev/null 2>&1; then',
    `cat > /etc/systemd/system/${SWARM_GUARD_UNIT} <<'DECABILL_EOF'`,
    ...unit,
    'DECABILL_EOF',
    `systemctl daemon-reload >/dev/null 2>&1 && systemctl enable ${SWARM_GUARD_UNIT} >/dev/null 2>&1 || true`,
    'fi',
    'fi',
  ];
}

function prepareLines(swarmId: string, mtu: number): string[] {
  if (!UUID_PATTERN.test(swarmId)) throw new Error('Invalid swarm id');

  const size = integer(mtu, 1000, 9000);

  return [
    'set -e',
    `[ "$(docker info --format '{{.Swarm.LocalNodeState}}')" = inactive ] || { echo 'already in a swarm' >&2; exit ${SWARM_EXISTS_EXIT_CODE}; }`,
    `mkdir -p ${SWARM_HOST_DIR}`,
    `chmod 700 ${SWARM_HOST_DIR}`,
    ...guardLines(),
    // Docker creates this bridge itself (with 1500 bytes) when it is missing; one in use is left alone.
    `B=$(docker network inspect docker_gwbridge --format '{{index .Options "${SWARM_MTU_OPTION}"}} {{len .Containers}}' 2>/dev/null || true)`,
    `case "$B" in ''|*' 0') if [ "\${B% *}" != ${size} ]; then`,
    '[ -z "$B" ] || docker network rm docker_gwbridge >/dev/null',
    `docker network create --driver bridge --opt com.docker.network.bridge.name=docker_gwbridge --opt com.docker.network.bridge.enable_icc=false --opt com.docker.network.bridge.enable_ip_masquerade=true --opt ${SWARM_MTU_OPTION}=${size} docker_gwbridge >/dev/null`,
    'fi;; esac',
    `printf '%s\\n' ${swarmId} > ${SWARM_MARKER_FILE}`,
  ];
}

/** Remembers the node id: a swarm somebody creates on the host later is not mistaken for ours. */
function markLines(swarmId: string): string[] {
  return [`printf '%s %s\\n' ${swarmId} "$(docker info --format '{{.Swarm.NodeID}}')" > ${SWARM_MARKER_FILE}`];
}

/** Creates the swarm; Docker only listens on the Interconnect address. */
export function swarmInitScript(input: { swarmId: string; address: string; pool: string; mtu: number }): string {
  const ip = address(input.address);

  return [
    ...prepareLines(input.swarmId, input.mtu),
    `docker swarm init --advertise-addr ${ip} --listen-addr ${ip}:${SWARM_MANAGEMENT_PORT} --data-path-addr ${ip} --default-addr-pool ${cidr(input.pool)} --default-addr-pool-mask-length ${SWARM_SUBNET_PREFIX} >/dev/null || { rm -f ${SWARM_MARKER_FILE}; exit 1; }`,
    ...markLines(input.swarmId),
    `docker info --format '{{.Swarm.Cluster.ID}} {{.Swarm.NodeID}}'`,
  ].join('\n');
}

/** Value of Docker's MTU option for overlay networks: Docker takes its own overhead off again. */
export function overlayMtuOption(mtu: number): number {
  return integer(mtu, 1000, 9000) + SWARM_OVERLAY_OVERHEAD;
}

/** Ingress and shared network with the right MTU. Safe to repeat; ingress is only replaced while nothing uses it. */
export function swarmNetworksScript(mtu: number): string {
  const size = overlayMtuOption(mtu);

  return [
    'set -e',
    `if [ "$(docker network inspect ingress --format '{{index .Options "${SWARM_MTU_OPTION}"}}' 2>/dev/null)" != ${size} ]; then`,
    'if docker network inspect ingress >/dev/null 2>&1; then echo y | docker network rm ingress >/dev/null; fi',
    'i=0; while docker network inspect ingress >/dev/null 2>&1; do i=$((i+1)); [ $i -lt 30 ] || exit 1; sleep 1; done',
    `docker network create --driver overlay --ingress --opt ${SWARM_MTU_OPTION}=${size} ingress >/dev/null`,
    'fi',
    `docker network inspect ${SWARM_DEFAULT_NETWORK} >/dev/null 2>&1 || docker network create --driver overlay --attachable --opt ${SWARM_MTU_OPTION}=${size} ${SWARM_DEFAULT_NETWORK} >/dev/null`,
  ].join('\n');
}

/** Prints the join token of a role (sensitive: never stored or logged). */
export function swarmTokenScript(role: SwarmRole): string {
  return `docker swarm join-token -q ${role === 'manager' ? 'manager' : 'worker'}`;
}

/** Joins with the token from stdin and prints the node id. */
export function swarmJoinScript(input: {
  swarmId: string;
  address: string;
  managerAddress: string;
  mtu: number;
}): string {
  const ip = address(input.address);

  return [
    'IFS= read -r T',
    ...prepareLines(input.swarmId, input.mtu),
    `docker swarm join --token "$T" --advertise-addr ${ip} --listen-addr ${ip}:${SWARM_MANAGEMENT_PORT} --data-path-addr ${ip} ${address(input.managerAddress)}:${SWARM_MANAGEMENT_PORT} >/dev/null || { docker swarm leave --force >/dev/null 2>&1 || true; rm -f ${SWARM_MARKER_FILE}; exit 1; }`,
    ...markLines(input.swarmId),
    `docker info --format '{{.Swarm.NodeID}}'`,
  ].join('\n');
}

/**
 * `_dcb_gave_up <service ids>` prints the names of services with local data that Swarm no longer starts, because they
 * failed as often as `max_attempts` allows.
 */
function gaveUpLines(): string[] {
  return [
    '_dcb_gave_up() { for _dcb_s in "$@"; do',
    `_dcb_l=$(docker service inspect "$_dcb_s" --format '{{with .Spec.TaskTemplate.RestartPolicy}}{{with .MaxAttempts}}{{.}}{{end}}{{end}} {{with .Spec.Mode.Replicated}}{{.Replicas}}{{end}} {{json .Spec.TaskTemplate.ContainerSpec.Mounts}}' 2>/dev/null) || continue`,
    `case "$_dcb_l" in ' '*|'0 '*|*' 0 '*) continue;; *${SWARM_VOLUMES_DIR}/*) ;; *) continue;; esac`,
    `_dcb_t=$(docker service ps "$_dcb_s" --format '{{.DesiredState}}' 2>/dev/null) || continue`,
    `[ -z "$_dcb_t" ] || printf '%s\\n' "$_dcb_t" | grep -qvE '^(Shutdown|Remove)$' || docker service inspect "$_dcb_s" --format '{{.Spec.Name}}' || true`,
    'done; }',
  ];
}

/**
 * `_dcb_forgotten` prints the ids of services Swarm forgot to start: a service that is updated while its containers wait
 * for a server is no longer looked at, also when the server is back. Nothing of them runs or stops on a server that
 * answers. Once updated with `--force` they count as waiting again, not as forgotten.
 */
function forgottenLines(): string[] {
  return [
    `_dcb_forgotten() { _dcb_n=$(docker node ls --format '{{.ID}} {{.Status}}' | sed -n 's/ Ready$//p' | tr '\\n' ' ')`,
    '_dcb_l=$(docker service ls -q --filter mode=replicated) || return 0',
    '[ -n "$_dcb_l" ] || return 0',
    // Not by the number of replicas: it includes containers Docker replaced on a server that is off. Unresolved, the
    // name is the id of the service and the number of the container.
    `docker service ps $_dcb_l --no-trunc --no-resolve --format '{{.Name}}|{{.ID}}|{{.Node}}|{{.DesiredState}}|{{.CurrentState}}' 2>/dev/null | awk -F'|' -v ready="$_dcb_n" 'BEGIN { n = split(ready, r, / +/); for (i = 1; i <= n; i++) up[r[i]] = 1 } { s = $1; sub(/[.].*/, "", s) } $4 !~ /^(Shutdown|Remove)$/ { if ($5 ~ /^Pending/) ids[s] = ids[s] " " $2; else busy[s] = 1 } $5 ~ /^(${LIVE_TASK_STATES})/ && ($3 in up) { busy[s] = 1 } END { for (s in ids) if (!(s in busy)) print s ids[s] }' | while read -r _dcb_s _dcb_t; do`,
    `_dcb_u=$(docker service inspect "$_dcb_s" --format '{{.UpdatedAt}}' 2>/dev/null) || continue`,
    `_dcb_c=$(docker inspect --type task --format '{{.CreatedAt}}' $_dcb_t 2>/dev/null | LC_ALL=C sort | tail -n 1) || continue`,
    `[ -n "$_dcb_c" ] && [ "$_dcb_c" != "$_dcb_u" ] && [ "$(printf '%s\\n%s\\n' "$_dcb_c" "$_dcb_u" | LC_ALL=C sort | head -n 1)" = "$_dcb_c" ] || continue`,
    'echo "$_dcb_s"',
    'done; }',
  ];
}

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

/** Seconds a manager gets to find a leader before its majority counts as lost (an election takes a few). */
const LEADER_WAIT_S = 15;
/** Docker waits for its containers to stop, systemd ends it after 90 seconds. */
const DOCKER_RESTART_S = 150;
/** `_dcb_leader`: a leader is known, so the managers have a majority. */
const LEADER_LINE = '_dcb_leader() { timeout 10 docker node ls >/dev/null 2>&1; }';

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
  if (!UUID_PATTERN.test(input.swarmId)) throw new Error('Invalid swarm id');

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

/** Nodes that are not back after this time are reported like in normal operation. */
const RECONNECT_WAIT_S = 90;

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

/** The progress note of {@link swarmRecoverScript} is not needed any more. */
export const SWARM_RECOVERED_SCRIPT = `rm -f ${SWARM_RECOVERY_FILE} ${SWARM_RECOVERY_CONTAINERS_FILE}`;

/**
 * On a manager from before the swarm was recovered with `managerId`. Docker normally notices by itself that it is no
 * manager any more, gives up what it knew and joins again. It only has to `leave` when it still does not see the other
 * one a while later: then it waits for a majority, or has one with others like it.
 */
export function swarmFormerManagerScript(swarmId: string, managerId: string, leave: boolean): string {
  return [
    `[ "$(docker info --format '{{.Swarm.LocalNodeState}} {{.Swarm.ControlAvailable}}' 2>/dev/null)" != 'active false' ] || exit ${SWARM_TAKEN_BACK_EXIT_CODE}`,
    `[ "$(timeout 10 docker node inspect ${objectId(managerId)} --format '{{with .ManagerStatus}}{{.Reachability}}{{end}}' 2>/dev/null)" != reachable ] || exit ${SWARM_TAKEN_BACK_EXIT_CODE}`,
    ...(leave ? [swarmLeaveScript(swarmId)] : ['docker info >/dev/null 2>&1']),
  ].join('\n');
}

/** On a manager: takes the role away and waits until the node has no vote any more; 1: it still has one. */
export function swarmDemoteScript(nodeId: string): string {
  const id = objectId(nodeId);

  return [
    `docker node inspect ${id} >/dev/null 2>&1 || exit 0`,
    `[ "$(docker node inspect ${id} --format '{{.Spec.Role}}')" = worker ] || docker node update --role worker ${id} >/dev/null || exit 1`,
    `i=0; while :; do V=$(docker node inspect ${id} --format '{{if .ManagerStatus}}yes{{else}}no{{end}}' 2>/dev/null); [ "$V" = no ] && exit 0; i=$((i+1)); [ $i -lt 15 ] || { echo 'Docker still counts it as a manager' >&2; exit 1; }; sleep 1; done`,
  ].join('\n');
}

/**
 * On the demoted server: waits until Docker has stopped its manager. Switched off before that, it would come back with
 * the certificate of a manager and take part in the votes once more. 4: Docker does not answer.
 */
export const SWARM_DEMOTED_SCRIPT = `i=0; while :; do S=$(docker info --format '{{.Swarm.ControlAvailable}}' 2>/dev/null); [ "$S" = false ] && exit 0; i=$((i+1)); [ $i -lt 20 ] || { [ -n "$S" ] || exit 4; exit ${SWARM_STILL_MANAGER_EXIT_CODE}; }; sleep 1; done`;

/** Applies the wanted role and availability of a node (on a manager). */
export function swarmNodeUpdateScript(
  nodeId: string,
  change: { role?: SwarmRole; availability?: SwarmAvailability },
): string {
  const options = [
    change.role ? `--role ${change.role === 'manager' ? 'manager' : 'worker'}` : '',
    change.availability ? `--availability ${change.availability === 'drain' ? 'drain' : 'active'}` : '',
  ].filter(Boolean);

  return `docker node update ${options.join(' ')} ${objectId(nodeId)} >/dev/null`;
}

export function swarmNodeRemoveScript(nodeId: string): string {
  const id = objectId(nodeId);

  // A manager that is gone has to lose its vote first; a node somebody removed already is fine.
  return [
    `docker node inspect ${id} >/dev/null 2>&1 || exit 0`,
    `docker node demote ${id} >/dev/null 2>&1 || true`,
    `i=0; until docker node rm --force ${id} >/dev/null 2>&1; do i=$((i+1)); [ $i -lt 15 ] || { docker node rm --force ${id}; exit 1; }; sleep 1; done`,
  ].join('\n');
}

/** Replaces both join tokens, so those a removed server knew are worthless. */
export const SWARM_ROTATE_TOKENS_SCRIPT = [
  'set -e',
  'docker swarm join-token --rotate -q worker >/dev/null',
  'docker swarm join-token --rotate -q manager >/dev/null',
].join('\n');

/**
 * Takes the host out of the swarm it was put into by Decabill and removes what was set up for it. A host in another
 * swarm (or none) only loses the leftovers.
 */
export function swarmLeaveScript(swarmId: string): string {
  if (!UUID_PATTERN.test(swarmId)) throw new Error('Invalid swarm id');

  return [
    'M= N=',
    `[ ! -f ${SWARM_MARKER_FILE} ] || read -r M N < ${SWARM_MARKER_FILE}`,
    `[ "$M" = ${swarmId} ] || exit 0`,
    `S=$(docker info --format '{{.Swarm.LocalNodeState}} {{.Swarm.NodeID}}') || exit 1`,
    `case "$S" in inactive*) ;; *) if [ -z "$N" ] || [ "\${S#* }" = "$N" ]; then docker swarm leave --force >/dev/null || exit 1; fi;; esac`,
    `if command -v nft >/dev/null 2>&1; then nft delete table inet ${SWARM_GUARD_TABLE} 2>/dev/null; fi`,
    `if [ -f /etc/systemd/system/${SWARM_GUARD_UNIT} ]; then systemctl disable ${SWARM_GUARD_UNIT} >/dev/null 2>&1; rm -f /etc/systemd/system/${SWARM_GUARD_UNIT}; systemctl daemon-reload >/dev/null 2>&1; fi`,
    // Volumes are locked and stay; nothing watches them any more.
    `rm -f ${SWARM_VOLUMES_DIR}/*/mount`,
    `if [ -f /etc/systemd/system/${SWARM_VOLUME_GUARD_UNIT} ]; then systemctl disable --now ${SWARM_VOLUME_GUARD_UNIT} >/dev/null 2>&1; fi`,
    `rm -f ${SWARM_VOLUMES_DIR}/*/mount`,
    `rm -rf ${SWARM_HOST_DIR}`,
    'exit 0',
  ].join('\n');
}

// ---- stacks and services ----

function encode(text: string): string {
  return Buffer.from(text, 'utf8').toString('base64');
}

/** stdin of {@link swarmStackDeployScript}: the file, then one line per variable (`KEY <base64 value>`). */
export function swarmStackDeployInput(files: { composeYaml: string; env: ReadonlyArray<[string, string]> }): string {
  return [encode(files.composeYaml), ...files.env.map(([key, value]) => `${key} ${encode(value)}`), '', ''].join('\n');
}

/** Exports the variables that follow; `x` keeps line breaks at the end of a value. */
const ENV_LOOP = `while IFS=' ' read -r _dcb_k _dcb_v && [ -n "$_dcb_k" ]; do _dcb_v=$(printf %s "$_dcb_v" | base64 -d; echo x); export "$_dcb_k=\${_dcb_v%x}" || exit 1; done <<_DCB_ENV`;

/**
 * Reads what {@link swarmStackDeployInput} wrote: the file in `$_dcb_file`; `_dcb_docker` runs Docker with the variables
 * in its environment. Only that command sees them, so none can replace a value of the script.
 */
function stackInputLines(): string[] {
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

/** Prints the file as Docker resolves it, with the values of all variables (sensitive). */
export const SWARM_STACK_CONFIG_SCRIPT = [
  ...stackInputLines(),
  `_dcb_docker stack config -c "$_dcb_file" || exit ${SWARM_STACK_INVALID_EXIT_CODE}`,
].join('\n');

/** Service of a stack and the volumes with local data it has in the new file. */
export interface StackServiceVolumes {
  service: string;
  volumeIds: string[];
}

/**
 * A service that has a volume it does not have in the new file (it was renamed or removed, or the volume now belongs to
 * another service) is stopped before anything new starts: Docker would let both write to the volume for a while.
 */
function stopOldServicesLines(stack: string, services: readonly StackServiceVolumes[]): string[] {
  const kept = services.map(({ service, volumeIds }) => [`${stack}_${service}`, ...volumeIds].join(' ')).join('\n');

  return [
    `_dcb_kept=$(printf %s ${encode(kept)} | base64 -d)`,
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

/** How a stack another add-on owns differs from one of a customer (see `ownedStackDeployScript`). */
export interface OwnedStackDeploy {
  /** Number of configs that follow the stack file on stdin. */
  files: number;
  /** After the stack file was found valid, before anything changes. */
  prepare: string[];
  /** Lines that run the given `docker stack deploy`. */
  deploy: (command: string) => string[];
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
  const refuse = (text: string, code: number) => `{ echo ${shellQuote(text)} >&2; exit ${code}; }`;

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

/** Id, name and stack of every service (ids as containers have them in their labels). */
export const SWARM_SERVICE_NAMES_SCRIPT = `docker service ls -q | xargs -r docker service inspect --format '{{.ID}} {{.Spec.Name}} {{index .Spec.Labels "com.docker.stack.namespace"}}'`;

/** Prints the ids of the given nodes that are back in the swarm. */
export function swarmReadyNodesScript(nodeIds: readonly string[]): string {
  return `docker node inspect ${nodeIds.map(objectId).join(' ')} --format '{{.ID}} {{.Status.State}}' 2>/dev/null | sed -n 's/ ready$//p'`;
}

export const SWARM_SERVICES_SCRIPT = [
  'set -e',
  'S=$(docker service ls -q)',
  `echo '@@services'; [ -z "$S" ] || docker service inspect $S --format '{{json .}}'`,
  `echo '@@tasks'; [ -z "$S" ] || docker service ps $S --no-trunc --format '{{json .}}'`,
  `echo '@@nodes'; docker node ls --format '{{json .}}'`,
].join('\n');

export function swarmServiceScaleScript(serviceId: string, replicas: number): string {
  return `docker service scale --detach ${objectId(serviceId)}=${integer(replicas, 0, 10_000)} >/dev/null`;
}

export function swarmServiceRestartScript(serviceId: string): string {
  return `docker service update --detach --force ${objectId(serviceId)} >/dev/null`;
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

export function swarmServiceLogsScript(serviceId: string, tail: number): string {
  // Docker keeps waiting for nodes that do not answer.
  return `timeout 20 docker service logs --timestamps --tail ${integer(tail, 1, 1000)} ${objectId(serviceId)} 2>&1; R=$?; [ $R -eq 124 ] || exit $R`;
}
