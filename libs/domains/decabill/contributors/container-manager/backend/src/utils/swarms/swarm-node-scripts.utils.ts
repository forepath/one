import type { SwarmAvailability, SwarmRole } from '../../constants/container-swarm.constants';
import { SWARM_TAKEN_BACK_EXIT_CODE } from '../../constants/swarm-exit-codes.constants';

import { objectId } from './swarm-script-values.utils';
import { swarmLeaveScript } from './swarm-setup-scripts.utils';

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

/** Prints the ids of the given nodes that are back in the swarm. */
export function swarmReadyNodesScript(nodeIds: readonly string[]): string {
  return `docker node inspect ${nodeIds.map(objectId).join(' ')} --format '{{.ID}} {{.Status.State}}' 2>/dev/null | sed -n 's/ ready$//p'`;
}
