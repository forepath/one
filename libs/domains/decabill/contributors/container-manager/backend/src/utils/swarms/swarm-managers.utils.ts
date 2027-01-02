import type { SwarmState, SwarmWarning } from '../../constants/container-swarm.constants';
import type { SwarmRecoveryRefusal } from '../../constants/swarm-recovery.constants';
import type { ContainerSwarmNodeEntity } from '../../entities/container-swarm-node.entity';
import type { SwarmHostStatus, SwarmNodeFacts, SwarmObservation } from '../../types/swarm-state.types';
import type { Manager, SwarmServer } from '../../types/swarms.types';

function isFormer({ reason }: SwarmNodeFacts): boolean {
  return isFormerManager({ reason: reason ?? null });
}

function isWithoutMajority(node: SwarmNodeFacts): boolean {
  return node.reason === 'no_majority';
}

function rank(node: ContainerSwarmNodeEntity): number {
  const stays = node.role === 'manager' ? 0 : 4;

  return stays + (node.state === 'ready' ? (node.leader ? 0 : 1) : node.state === 'unreachable' ? 2 : 3);
}

/** Managers that have to answer so the swarm can be changed. */
export function managerMajority(managers: number): number {
  return Math.floor(managers / 2) + 1;
}

/**
 * Whether the managers can still decide once `id` has no vote any more. Only those count as present that are certain:
 * they answer and are to stay managers.
 */
export function keepsMajority(managers: ReadonlyArray<{ id: string; certain: boolean }>, id: string): boolean {
  const others = managers.filter((entry) => entry.id !== id);

  return others.length > 0 && others.filter((entry) => entry.certain).length >= managerMajority(others.length);
}

export function swarmWarnings(nodes: readonly SwarmNodeFacts[], state?: SwarmState): SwarmWarning[] {
  const staying = nodes.filter((node) => node.state !== 'leaving');
  const managers = staying.filter((node) => node.role === 'manager');
  // Managers from before a recovery have no vote until they have joined again.
  const rejoining = managers.some(isFormer);
  const joined = managers.filter((node) => !isFormer(node) && (node.state === 'ready' || node.state === 'unreachable'));
  const ready = joined.filter((node) => node.state === 'ready').length;
  const warnings: SwarmWarning[] = [];

  // Advice about the number of managers comes once there is a swarm again that could follow it.
  if (state === 'unreachable') return [nodes.some(isWithoutMajority) ? 'majority_lost' : 'no_manager'];

  if (state === 'recovering') return [];

  // Their number is settled once they are back.
  if (rejoining) warnings.push('managers_rejoining');
  else if (staying.length > 1 && managers.length === 1) warnings.push('single_manager');
  else if (managers.length > 0 && managers.length % 2 === 0) warnings.push('even_managers');

  if (joined.length > 0 && ready < managerMajority(joined.length)) warnings.push('majority_lost');
  else if (joined.length > 2 && ready === managerMajority(joined.length)) warnings.push('majority_at_risk');

  if (managers.length > 0 && managers.every((node) => node.ending) && staying.some((node) => !node.ending)) {
    warnings.push('last_manager_ending');
  }

  return warnings;
}

/**
 * Judges what the hosts say right now. `recorded`: Docker ids of the managers Decabill knows. Docker may count others
 * too, e.g. a server that was made a worker and switched off before Docker had taken its vote.
 */
export function recoveryRefusal(
  statuses: readonly SwarmHostStatus[],
  recorded: readonly string[],
): SwarmRecoveryRefusal | null {
  const answering = statuses.filter((status) => status.own && status.isManager);

  if (answering.length === 0) return 'no_manager';

  if (answering.some((status) => status.hasLeader)) return 'working';

  const known = new Set([...recorded, ...answering.flatMap((status) => status.managers)]);

  // A single manager without a leader waits for a vote nobody gives any more.
  return answering.length > 1 && answering.length >= managerMajority(known.size) ? 'enough_managers' : null;
}

/** Number of managers Docker recommends for a number of nodes: odd, at most 5. */
export function recommendedManagers(nodes: number): number {
  return nodes >= 7 ? 5 : nodes >= 3 ? 3 : 1;
}

/** What such a manager knows may be outdated: it never speaks for the swarm until Docker has taken it back. */
export function isFormerManager({ reason }: { reason: string | null }): boolean {
  return reason === 'rejoin_pending' || reason === 'recovery_unfinished';
}

/** Not certain yet that Docker has taken the vote of the former manager. */
export function isDemoting(node: ContainerSwarmNodeEntity): boolean {
  return node.role === 'worker' && node.actualRole === 'manager';
}

/** Why a manager must not be demoted now: the others could not decide anything any more. */
export function demotionProblem(
  node: ContainerSwarmNodeEntity,
  nodes: readonly ContainerSwarmNodeEntity[],
  manager: Manager,
  observation: SwarmObservation,
): string | null {
  if (manager.node.id === node.id) return 'No other manager answers';

  const voters = observation.nodes
    .filter((entry) => entry.voter)
    .map((entry) => {
      const other = nodes.find(({ dockerNodeId }) => dockerNodeId === entry.dockerNodeId);

      return { id: entry.dockerNodeId, certain: entry.ready && entry.role === 'manager' && other?.state !== 'leaving' };
    });

  return keepsMajority(voters, node.dockerNodeId as string)
    ? null
    : 'Without this manager, the others would have no majority';
}

/**
 * Managers in the order they are asked: the leader first, those that are to stop being managers last. Never one from
 * before the swarm was recovered: it may speak for a swarm of its own.
 */
export function managersOf(nodes: ContainerSwarmNodeEntity[], servers: Map<string, SwarmServer>): Manager[] {
  return nodes
    .filter((node) => node.dockerNodeId && !isFormerManager(node) && (node.actualRole ?? node.role) === 'manager')
    .sort((a, b) => rank(a) - rank(b))
    .flatMap((node) => {
      const server = servers.get(node.itemId);

      return server && !server.missing.includes('suspended') ? [{ node, server }] : [];
    });
}
