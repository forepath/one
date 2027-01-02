import { SWARM_DEFAULT_NETWORK } from '@decabill/container-manager-api';

import { SWARM_VOLUME_GUARD_UNIT, SWARM_VOLUMES_DIR } from '../../constants/container-swarm-volumes.constants';
import {
  SWARM_GUARD_TABLE,
  SWARM_GUARD_UNIT,
  SWARM_HOST_DIR,
  SWARM_MANAGEMENT_PORT,
  SWARM_MARKER_FILE,
  SWARM_OVERLAY_OVERHEAD,
  SWARM_SUBNET_PREFIX,
  type SwarmRole,
} from '../../constants/container-swarm.constants';
import { SWARM_ID_PATTERN, SWARM_MTU_OPTION } from '../../constants/swarm-tasks.constants';

import { prepareLines } from './swarm-guard-scripts.utils';
import { address, cidr, integer } from './swarm-script-values.utils';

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
 * Takes the host out of the swarm it was put into by Decabill and removes what was set up for it. A host in another
 * swarm (or none) only loses the leftovers.
 */
export function swarmLeaveScript(swarmId: string): string {
  if (!SWARM_ID_PATTERN.test(swarmId)) throw new Error('Invalid swarm id');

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
