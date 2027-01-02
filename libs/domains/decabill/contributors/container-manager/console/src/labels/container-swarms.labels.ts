import type { SwarmNodeState, SwarmStackState, SwarmState } from '@decabill/container-manager-api';
import type { FpcTableState } from '@forepath/shared/frontend/ui-components';

import type { ContainerManagerOwner } from '../types/container-manager.types';
import type {
  Swarm,
  SwarmChange,
  SwarmDetail,
  SwarmNode,
  SwarmNodeReason,
  SwarmRecoveryRefusal,
  SwarmRole,
  SwarmServerOption,
  SwarmService,
  SwarmStack,
  SwarmStackHint,
  SwarmWarning,
} from '../types/container-swarms.types';

import { volumeErrorText, volumeKeptText } from './container-swarm-volumes.labels';

export function swarmStates(): Record<SwarmState, FpcTableState> {
  return {
    planned: {
      label: $localize`:@@container-manager-swarm-statePlanned:Planned`,
      tone: 'neutral',
      icon: 'calendar2-event',
    },
    starting: {
      label: $localize`:@@container-manager-swarm-stateStarting:Starting`,
      tone: 'primary',
      icon: 'arrow-repeat',
    },
    active: { label: $localize`:@@container-manager-swarm-stateActive:Active`, tone: 'success' },
    degraded: { label: $localize`:@@container-manager-swarm-stateDegraded:A server is missing`, tone: 'warning' },
    unreachable: { label: $localize`:@@container-manager-swarm-stateUnreachable:Unreachable`, tone: 'danger' },
    recovering: {
      label: $localize`:@@container-manager-swarm-stateRecovering:Being recovered`,
      tone: 'primary',
      icon: 'arrow-repeat',
    },
    failed: { label: $localize`:@@container-manager-swarm-stateFailed:Failed`, tone: 'danger' },
    dissolving: {
      label: $localize`:@@container-manager-swarm-stateDissolving:Being dissolved`,
      tone: 'primary',
      icon: 'arrow-repeat',
    },
  };
}

export function nodeStates(): Record<SwarmNodeState, FpcTableState> {
  return {
    planned: {
      label: $localize`:@@container-manager-swarm-statePlanned:Planned`,
      tone: 'neutral',
      icon: 'calendar2-event',
    },
    waiting: {
      label: $localize`:@@container-manager-swarm-nodeWaiting:Waiting`,
      tone: 'info',
      icon: 'hourglass-split',
    },
    joining: {
      label: $localize`:@@container-manager-swarm-nodeJoining:Joining`,
      tone: 'primary',
      icon: 'arrow-repeat',
    },
    ready: { label: $localize`:@@container-manager-swarm-nodeReady:Ready`, tone: 'success' },
    leaving: {
      label: $localize`:@@container-manager-swarm-nodeLeaving:Leaving`,
      tone: 'primary',
      icon: 'arrow-repeat',
    },
    failed: { label: $localize`:@@container-manager-swarm-stateFailed:Failed`, tone: 'danger' },
    unreachable: { label: $localize`:@@container-manager-swarm-stateUnreachable:Unreachable`, tone: 'danger' },
  };
}

export function stackStates(): Record<SwarmStackState, FpcTableState> {
  return {
    pending: {
      label: $localize`:@@container-manager-swarm-stackPending:Waiting`,
      tone: 'info',
      icon: 'hourglass-split',
    },
    deploying: {
      label: $localize`:@@container-manager-swarm-stackDeploying:Being deployed`,
      tone: 'primary',
      icon: 'arrow-repeat',
    },
    deployed: { label: $localize`:@@container-manager-swarm-stackDeployed:Deployed`, tone: 'success' },
    blocked: {
      label: $localize`:@@container-manager-swarm-stackBlocked:Waits for its data`,
      tone: 'warning',
      icon: 'hourglass-split',
    },
    failed: { label: $localize`:@@container-manager-swarm-stateFailed:Failed`, tone: 'danger' },
    removing: {
      label: $localize`:@@container-manager-swarm-stackRemoving:Being removed`,
      tone: 'primary',
      icon: 'arrow-repeat',
    },
  };
}

/** All, some or none of the wanted containers run. */
export function serviceState({ mode, running, replicas }: SwarmService): FpcTableState {
  if (mode === 'job') {
    return {
      label: $localize`:@@container-manager-swarm-serviceJob:One-time job`,
      tone: running > 0 ? 'primary' : 'neutral',
    };
  }

  if (replicas === 0) {
    return {
      label: $localize`:@@container-manager-swarm-serviceStopped:Scaled to 0`,
      tone: 'neutral',
      icon: 'stop-fill',
    };
  }

  if (running >= replicas) {
    return { label: $localize`:@@container-manager-swarm-serviceRunning:Running`, tone: 'success', icon: 'play-fill' };
  }

  return running > 0
    ? { label: $localize`:@@container-manager-swarm-servicePartly:Partly running`, tone: 'warning' }
    : { label: $localize`:@@container-manager-swarm-serviceDown:Not running`, tone: 'danger' };
}

export function roleLabels(): Record<SwarmRole, string> {
  return {
    manager: $localize`:@@container-manager-swarm-roleManager:Manager`,
    worker: $localize`:@@container-manager-swarm-roleWorker:Worker`,
  };
}

/** Why a server waits or failed, and what helps. */
export function reasonLabels(): Record<SwarmNodeReason, string> {
  return {
    provisioning: $localize`:@@container-manager-swarm-reasonProvisioning:The server is still being set up`,
    suspended: $localize`:@@container-manager-swarm-reasonSuspended:The service is suspended`,
    containers_missing: $localize`:@@container-manager-swarm-reasonContainers:The Containers add-on is missing`,
    interconnect_missing: $localize`:@@container-manager-swarm-reasonInterconnect:The Interconnect add-on is missing`,
    waiting_for_nodes: $localize`:@@container-manager-swarm-reasonNodes:Two servers must be ready, one of them a manager`,
    not_member: $localize`:@@container-manager-swarm-reasonNotMember:The server is not in the network of the swarm`,
    member_pending: $localize`:@@container-manager-swarm-reasonMemberPending:The server is still joining the network`,
    policy_pending: $localize`:@@container-manager-swarm-reasonPolicyPending:The servers are taking over the traffic rules of the network`,
    server_unreachable: $localize`:@@container-manager-swarm-reasonServerUnreachable:The server does not answer`,
    docker_missing: $localize`:@@container-manager-swarm-reasonDocker:Docker does not run on the server`,
    foreign_swarm: $localize`:@@container-manager-swarm-reasonForeign:The server is in a swarm that was set up outside of the console`,
    nftables_backend: $localize`:@@container-manager-swarm-reasonNftables:Docker uses its nftables backend, which does not support swarms`,
    live_restore: $localize`:@@container-manager-swarm-reasonLiveRestore:Docker's live restore is on, which does not work with swarms`,
    ports_in_use: $localize`:@@container-manager-swarm-reasonPorts:Ports 2377, 7946 or 4789 are used by another program`,
    address_conflict: $localize`:@@container-manager-swarm-reasonAddress:The addresses of the swarm are already used on the server`,
    join_failed: $localize`:@@container-manager-swarm-reasonJoinFailed:Joining failed`,
    leave_failed: $localize`:@@container-manager-swarm-reasonLeaveFailed:Leaving failed`,
    change_failed: $localize`:@@container-manager-swarm-reasonChangeFailed:The change could not be applied`,
    node_down: $localize`:@@container-manager-swarm-reasonNodeDown:The other servers do not reach this one`,
    no_majority: $localize`:@@container-manager-swarm-reasonNoMajority:The server answers, but the managers have no majority`,
    recovering: $localize`:@@container-manager-swarm-reasonRecovering:The swarm is being started again with this server`,
    rejoin_pending: $localize`:@@container-manager-swarm-reasonRejoin:The swarm was recovered without this server: it joins again as soon as it answers`,
    recovery_unfinished: $localize`:@@container-manager-swarm-reasonRecoveryUnfinished:A recovery did not finish: the server joins again once it reaches the swarm`,
  };
}

export function warningText(warning: SwarmWarning, swarm: Pick<SwarmDetail, 'recommendedManagers'>): string {
  switch (warning) {
    case 'single_manager':
      return $localize`:@@container-manager-swarm-warnSingleManager:The swarm has only one manager: without it nothing can be changed. ${swarm.recommendedManagers}:count: managers are recommended.`;
    case 'even_managers':
      return $localize`:@@container-manager-swarm-warnEvenManagers:An even number of managers tolerates no more failures than one less. ${swarm.recommendedManagers}:count: managers are recommended.`;
    case 'majority_at_risk':
      return $localize`:@@container-manager-swarm-warnMajorityAtRisk:If one more manager fails, the swarm cannot be managed any more.`;
    case 'majority_lost':
      return $localize`:@@container-manager-swarm-warnMajorityLost:The managers have lost their majority. Containers keep running, but nothing can be changed, and containers that fail are not started on another server.`;
    case 'no_manager':
      return $localize`:@@container-manager-swarm-warnNoManager:No manager answers, so nothing can be changed. Containers on servers that are on keep running. Check the managers and start those that are off.`;
    case 'managers_rejoining':
      return $localize`:@@container-manager-swarm-warnManagersRejoining:The swarm was recovered and works. Managers from before are still missing. They join again as soon as they answer.`;
    case 'last_manager_ending':
      return $localize`:@@container-manager-swarm-warnLastManagerEnding:The service of the last manager was cancelled. Make another server a manager.`;
  }
}

export function hintText({ code, service, value }: SwarmStackHint): string {
  switch (code) {
    case 'ignored_option':
      return $localize`:@@container-manager-swarm-hintIgnored:${service}:service:: swarms ignore ${value}:option:.`;
    case 'build_unsupported':
      return $localize`:@@container-manager-swarm-hintBuild:${service}:service:: images are not built, use one from a registry.`;
    case 'stop_first':
      return $localize`:@@container-manager-swarm-hintStopFirst:${service}:service:: the old container stops before the new one starts, so that both never use the same data.`;
    case 'short_grace':
      return $localize`:@@container-manager-swarm-hintShortGrace:${service}:service:: a stop grace period of ${value}:duration: may be too short to write all data. Two minutes are recommended.`;
    case 'unlocked_volume':
      return $localize`:@@container-manager-swarm-hintUnlockedVolume:${service}:service:: the driver of ${value}:volume: is unknown. The service stays on one server, but Decabill cannot check the data.`;
  }
}

/** Services Swarm does not start again, with what helps. */
export function stoppedServicesText({ stoppedServices }: Pick<SwarmStack, 'stoppedServices'>): string {
  const services = stoppedServices.join(', ');

  return services
    ? $localize`:@@container-manager-swarm-stackStopped:${services}:services: failed as often as max_attempts allows and stays stopped. Redeploy the stack to start it.`
    : '';
}

/** State of a stack; a deployed one whose services gave up is not fine. */
export function stackState(stack: Pick<SwarmStack, 'state' | 'stoppedServices'>): FpcTableState {
  const text = stack.state === 'deployed' ? stoppedServicesText(stack) : '';

  return text ? { label: text, tone: 'danger' } : stackStates()[stack.state];
}

/** Another add-on manages it: read-only here. */
export function ownedText(owner: ContainerManagerOwner): string {
  return $localize`:@@container-manager-ownedTitle:Managed by ${owner.label}:module:. Change it there.`;
}

/** What happened, by change kind. */
export function changeKindLabels(): Record<string, string> {
  return {
    'swarm.create': $localize`:@@container-manager-swarm-kindSwarmCreate:Swarm defined`,
    'swarm.update': $localize`:@@container-manager-swarm-kindSwarmUpdate:Swarm edited`,
    'swarm.dissolve': $localize`:@@container-manager-swarm-kindSwarmDissolve:Dissolving requested`,
    'swarm.start': $localize`:@@container-manager-swarm-kindSwarmStart:Swarm started`,
    'swarm.unreachable': $localize`:@@container-manager-swarm-kindSwarmUnreachable:Swarm unreachable`,
    'swarm.recover': $localize`:@@container-manager-swarm-kindSwarmRecover:Recovery requested`,
    'swarm.recovered': $localize`:@@container-manager-swarm-kindSwarmRecovered:Swarm recovered`,
    'node.rejoins': $localize`:@@container-manager-swarm-kindNodeRejoins:Former manager joins again`,
    'node.join': $localize`:@@container-manager-swarm-kindNodeJoin:Server added`,
    'node.joined': $localize`:@@container-manager-swarm-kindNodeJoined:Server joined`,
    'node.update': $localize`:@@container-manager-swarm-kindNodeUpdate:Server change requested`,
    'node.changed': $localize`:@@container-manager-swarm-kindNodeChanged:Server changed`,
    'node.leave': $localize`:@@container-manager-swarm-kindNodeLeave:Leaving requested`,
    'node.left': $localize`:@@container-manager-swarm-kindNodeLeft:Server left`,
    'node.failed': $localize`:@@container-manager-swarm-kindNodeFailed:Server has a problem`,
    'node.ready': $localize`:@@container-manager-swarm-kindNodeReady:Server is back`,
    'node.unreachable': $localize`:@@container-manager-swarm-kindNodeUnreachable:Server unreachable`,
    'stack.create': $localize`:@@container-manager-swarm-kindStackCreate:Stack added`,
    'stack.update': $localize`:@@container-manager-swarm-kindStackUpdate:Stack edited`,
    'stack.limits': $localize`:@@container-manager-swarm-kindStackLimits:Limits of a stack changed`,
    'stack.redeploy': $localize`:@@container-manager-swarm-kindStackRedeploy:Redeployment requested`,
    'stack.remove': $localize`:@@container-manager-swarm-kindStackRemove:Removal of a stack requested`,
    'stack.deployed': $localize`:@@container-manager-swarm-kindStackDeployed:Stack deployed`,
    'stack.removed': $localize`:@@container-manager-swarm-kindStackRemoved:Stack removed`,
    'stack.removing': $localize`:@@container-manager-swarm-kindStackRemoving:Removal waits for containers`,
    'stack.blocked': $localize`:@@container-manager-swarm-kindStackBlocked:Stack waits for its data`,
    'volume.take_over': $localize`:@@container-manager-swarm-kindVolumeTakeOver:Taking over earlier data requested`,
    'volume.start_empty': $localize`:@@container-manager-swarm-kindVolumeStartEmpty:Empty start confirmed`,
    'volume.accept': $localize`:@@container-manager-swarm-kindVolumeAccept:Outdated data confirmed`,
    'volume.move': $localize`:@@container-manager-swarm-kindVolumeMove:Move of a volume requested`,
    'volume.move_cancel': $localize`:@@container-manager-swarm-kindVolumeMoveCancel:Move of a volume cancelled`,
    'volume.delete': $localize`:@@container-manager-swarm-kindVolumeDelete:Data of a volume deleted`,
    'volume.deleted': $localize`:@@container-manager-swarm-kindVolumeDeleted:Large data of a volume deleted completely`,
    'volume.created': $localize`:@@container-manager-swarm-kindVolumeCreated:Volume created`,
    'volume.accepted': $localize`:@@container-manager-swarm-kindVolumeAccepted:Outdated data is used`,
    'volume.started_empty': $localize`:@@container-manager-swarm-kindVolumeStartedEmpty:Volume started empty`,
    'volume.taken_over': $localize`:@@container-manager-swarm-kindVolumeTakenOver:Earlier data taken over`,
    'volume.moved': $localize`:@@container-manager-swarm-kindVolumeMoved:Volume moved`,
    'volume.waiting': $localize`:@@container-manager-swarm-kindVolumeWaiting:Volume waits for its server`,
    'volume.missing': $localize`:@@container-manager-swarm-kindVolumeMissing:Data of a volume is missing`,
    'volume.outdated': $localize`:@@container-manager-swarm-kindVolumeOutdated:Data of a volume is outdated`,
    'volume.failed': $localize`:@@container-manager-swarm-kindVolumeFailed:Volume has a problem`,
    'volume.question': $localize`:@@container-manager-swarm-kindVolumeQuestion:Volume needs a decision`,
    'volume.ready': $localize`:@@container-manager-swarm-kindVolumeReady:Volume is ready again`,
    'service.scale': $localize`:@@container-manager-swarm-kindServiceScale:Service scaled`,
    'service.restart': $localize`:@@container-manager-swarm-kindServiceRestart:Service restarted`,
  };
}

/** Server or stack a history entry is about. */
export function changeSubject({ details }: SwarmChange): string {
  if (details['volume']) {
    return details['node'] ? `${details['volume']} (${details['node']})` : String(details['volume']);
  }

  return String(details['node'] ?? details['stack'] ?? details['name'] ?? '');
}

export function serverName(
  server: Pick<SwarmNode | SwarmServerOption, 'name' | 'hostname' | 'subscriptionNumber'>,
): string {
  return server.name || server.hostname || server.subscriptionNumber || '-';
}

/** State of a server with its reason: `Waiting (The Interconnect add-on is missing)`. */
export function nodeState(node: Pick<SwarmNode, 'state' | 'reason'>): FpcTableState {
  const state = nodeStates()[node.state];

  return node.reason ? { ...state, label: `${state.label} (${reasonLabels()[node.reason]})` } : state;
}

/** Docker needs a moment to take the vote of a former manager; until then it still counts. */
export function isDemoting(node: Pick<SwarmNode, 'role' | 'actualRole' | 'joinedAt'>): boolean {
  return node.role === 'worker' && node.actualRole === 'manager' && !!node.joinedAt;
}

/** From before a recovery: it counts again once the swarm has taken it back. */
export function isFormerManager({ reason }: Pick<SwarmNode, 'reason'>): boolean {
  return reason === 'rejoin_pending' || reason === 'recovery_unfinished';
}

/** Why a swarm cannot be recovered, and what to do instead. */
export function recoveryRefusalText(reason: SwarmRecoveryRefusal): string {
  switch (reason) {
    case 'working':
      return $localize`:@@container-manager-swarm-recoveryWorking:The managers reach each other again. The swarm goes on by itself shortly.`;
    case 'enough_managers':
      return $localize`:@@container-manager-swarm-recoveryEnough:Enough managers answer to go on together, but they do not reach each other. Check their network connection.`;
    case 'no_manager':
      return $localize`:@@container-manager-swarm-recoveryNoManager:No manager answers that could start the swarm again. Start at least one of them.`;
    case 'recovering':
      return $localize`:@@container-manager-swarm-recoveryRunning:The swarm is being recovered.`;
  }
}

/** Something is going on: the page looks again soon. */
export function isBusy(swarm: Pick<Swarm, 'state'> & Partial<Pick<SwarmDetail, 'nodes' | 'stacks'>>): boolean {
  return (
    swarm.state === 'starting' ||
    swarm.state === 'recovering' ||
    swarm.state === 'dissolving' ||
    !!swarm.nodes?.some((node) => node.state === 'joining' || node.state === 'leaving' || isDemoting(node)) ||
    !!swarm.stacks?.some(({ state }) => state === 'deploying' || state === 'removing')
  );
}

const ERRORS = (): Record<string, string> => ({
  CONTAINER_SWARM_IN_USE: $localize`:@@container-manager-swarm-errorInUse:This is the only server of the swarm. Dissolve the swarm instead.`,
  CONTAINER_SWARM_NOT_RUNNING: $localize`:@@container-manager-swarm-errorNotRunning:No manager of the swarm answers.`,
  CONTAINER_SWARM_LAST_MANAGER: $localize`:@@container-manager-swarm-errorLastManager:This is the last manager. Make another server a manager first.`,
  CONTAINER_SWARM_MAJORITY: $localize`:@@container-manager-swarm-errorMajority:Without this manager, the others would have no majority. Wait until all managers answer and role changes are done.`,
  CONTAINER_SWARM_MANAGER_DOWN: $localize`:@@container-manager-swarm-errorManagerDown:This manager does not answer. Wait until it is back, and remove it without the server only if it never comes back.`,
  CONTAINER_SWARM_FORMER_MANAGER: $localize`:@@container-manager-swarm-errorFormerManager:This manager is from before a recovery of the swarm. Removed now, it could go on as a second swarm.`,
  CONTAINER_SWARM_RECOVERING: $localize`:@@container-manager-swarm-errorRecovering:The swarm is being recovered. Try again when that is done.`,
  CONTAINER_SWARM_RECOVERY_REFUSED: $localize`:@@container-manager-swarm-errorRecoveryRefused:The swarm cannot be recovered with this server now.`,
  CONTAINER_SWARM_RECOVERY_CONFIRM: $localize`:@@container-manager-swarm-errorRecoveryConfirm:The state of the managers has changed. Check it and confirm again.`,
  CONTAINER_SWARM_SERVICE_TAKEN: $localize`:@@container-manager-swarm-errorServiceTaken:A server is already in a swarm.`,
  CONTAINER_SWARM_TOO_MANY_PORTS: $localize`:@@container-manager-swarm-errorTooManyPorts:The stacks of a swarm can publish 500 ports together at most.`,
  CONTAINER_SWARM_LIMIT_REACHED: $localize`:@@container-manager-swarm-errorLimitReached:The limit for this has been reached.`,
  CONTAINER_COMPOSE_TOO_LARGE: $localize`:@@container-manager-errorComposeTooLarge:The compose file or the .env file is too large.`,
  CONTAINER_COMPOSE_TOO_COMPLEX: $localize`:@@container-manager-errorComposeTooComplex:The compose file is too complex. Use fewer YAML references, services or list entries.`,
  CONTAINER_COMPOSE_BUSY: $localize`:@@container-manager-errorComposeBusy:Too many compose files are being read at the moment. Try again shortly.`,
  CONTAINER_MANAGER_SWARM_TASK: $localize`:@@container-manager-swarm-errorTask:This container belongs to a swarm. Change its service there.`,
  CONTAINER_MANAGER_COMPOSE_CONTAINER: $localize`:@@container-manager-swarm-errorComposeContainer:This container belongs to a compose project. Change its limits there.`,
});

/** Localized text of an API error with a known code. */
export function knownContainersError(error: unknown): string | undefined {
  const code = (error as { error?: { code?: string } } | null)?.error?.code;

  return code ? (ERRORS()[code] ?? volumeErrorText(code) ?? volumeKeptText(error)) : undefined;
}

/** Localized text of an API error; unknown ones show the message of the API. */
export function containersErrorMessage(error: unknown): string {
  const body = (error as { error?: { message?: string | string[] } } | null)?.error;
  const known = knownContainersError(error);
  const message = Array.isArray(body?.message) ? body.message[0] : body?.message;

  return known ?? message ?? $localize`:@@container-manager-swarm-errorUnexpected:The request failed. Try again.`;
}
