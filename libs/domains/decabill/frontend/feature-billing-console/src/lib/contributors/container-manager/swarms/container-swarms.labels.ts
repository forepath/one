import type { FpcTableState } from '@forepath/shared/frontend/ui-components';

import type { ContainerManagerOwner } from '../container-manager.types';

import { volumeErrorText, volumeKeptText } from './container-swarm-volumes.labels';
import type {
  Swarm,
  SwarmChange,
  SwarmDetail,
  SwarmNode,
  SwarmNodeReason,
  SwarmNodeState,
  SwarmRecoveryRefusal,
  SwarmRole,
  SwarmServerOption,
  SwarmService,
  SwarmStack,
  SwarmStackHint,
  SwarmStackState,
  SwarmState,
  SwarmWarning,
} from './container-swarms.types';

export function swarmStates(): Record<SwarmState, FpcTableState> {
  return {
    planned: {
      label: $localize`:@@featureContainerSwarm-statePlanned:Planned`,
      tone: 'neutral',
      icon: 'calendar2-event',
    },
    starting: {
      label: $localize`:@@featureContainerSwarm-stateStarting:Starting`,
      tone: 'primary',
      icon: 'arrow-repeat',
    },
    active: { label: $localize`:@@featureContainerSwarm-stateActive:Active`, tone: 'success' },
    degraded: { label: $localize`:@@featureContainerSwarm-stateDegraded:A server is missing`, tone: 'warning' },
    unreachable: { label: $localize`:@@featureContainerSwarm-stateUnreachable:Unreachable`, tone: 'danger' },
    recovering: {
      label: $localize`:@@featureContainerSwarm-stateRecovering:Being recovered`,
      tone: 'primary',
      icon: 'arrow-repeat',
    },
    failed: { label: $localize`:@@featureContainerSwarm-stateFailed:Failed`, tone: 'danger' },
    dissolving: {
      label: $localize`:@@featureContainerSwarm-stateDissolving:Being dissolved`,
      tone: 'primary',
      icon: 'arrow-repeat',
    },
  };
}

export function nodeStates(): Record<SwarmNodeState, FpcTableState> {
  return {
    planned: {
      label: $localize`:@@featureContainerSwarm-statePlanned:Planned`,
      tone: 'neutral',
      icon: 'calendar2-event',
    },
    waiting: { label: $localize`:@@featureContainerSwarm-nodeWaiting:Waiting`, tone: 'info', icon: 'hourglass-split' },
    joining: { label: $localize`:@@featureContainerSwarm-nodeJoining:Joining`, tone: 'primary', icon: 'arrow-repeat' },
    ready: { label: $localize`:@@featureContainerSwarm-nodeReady:Ready`, tone: 'success' },
    leaving: { label: $localize`:@@featureContainerSwarm-nodeLeaving:Leaving`, tone: 'primary', icon: 'arrow-repeat' },
    failed: { label: $localize`:@@featureContainerSwarm-stateFailed:Failed`, tone: 'danger' },
    unreachable: { label: $localize`:@@featureContainerSwarm-stateUnreachable:Unreachable`, tone: 'danger' },
  };
}

export function stackStates(): Record<SwarmStackState, FpcTableState> {
  return {
    pending: { label: $localize`:@@featureContainerSwarm-stackPending:Waiting`, tone: 'info', icon: 'hourglass-split' },
    deploying: {
      label: $localize`:@@featureContainerSwarm-stackDeploying:Being deployed`,
      tone: 'primary',
      icon: 'arrow-repeat',
    },
    deployed: { label: $localize`:@@featureContainerSwarm-stackDeployed:Deployed`, tone: 'success' },
    blocked: {
      label: $localize`:@@featureContainerSwarm-stackBlocked:Waits for its data`,
      tone: 'warning',
      icon: 'hourglass-split',
    },
    failed: { label: $localize`:@@featureContainerSwarm-stateFailed:Failed`, tone: 'danger' },
    removing: {
      label: $localize`:@@featureContainerSwarm-stackRemoving:Being removed`,
      tone: 'primary',
      icon: 'arrow-repeat',
    },
  };
}

/** All, some or none of the wanted containers run. */
export function serviceState({ mode, running, replicas }: SwarmService): FpcTableState {
  if (mode === 'job') {
    return {
      label: $localize`:@@featureContainerSwarm-serviceJob:One-time job`,
      tone: running > 0 ? 'primary' : 'neutral',
    };
  }

  if (replicas === 0) {
    return {
      label: $localize`:@@featureContainerSwarm-serviceStopped:Scaled to 0`,
      tone: 'neutral',
      icon: 'stop-fill',
    };
  }

  if (running >= replicas) {
    return { label: $localize`:@@featureContainerSwarm-serviceRunning:Running`, tone: 'success', icon: 'play-fill' };
  }

  return running > 0
    ? { label: $localize`:@@featureContainerSwarm-servicePartly:Partly running`, tone: 'warning' }
    : { label: $localize`:@@featureContainerSwarm-serviceDown:Not running`, tone: 'danger' };
}

export function roleLabels(): Record<SwarmRole, string> {
  return {
    manager: $localize`:@@featureContainerSwarm-roleManager:Manager`,
    worker: $localize`:@@featureContainerSwarm-roleWorker:Worker`,
  };
}

/** Why a server waits or failed, and what helps. */
export function reasonLabels(): Record<SwarmNodeReason, string> {
  return {
    provisioning: $localize`:@@featureContainerSwarm-reasonProvisioning:The server is still being set up`,
    suspended: $localize`:@@featureContainerSwarm-reasonSuspended:The service is suspended`,
    containers_missing: $localize`:@@featureContainerSwarm-reasonContainers:The Containers add-on is missing`,
    interconnect_missing: $localize`:@@featureContainerSwarm-reasonInterconnect:The Interconnect add-on is missing`,
    waiting_for_nodes: $localize`:@@featureContainerSwarm-reasonNodes:Two servers must be ready, one of them a manager`,
    not_member: $localize`:@@featureContainerSwarm-reasonNotMember:The server is not in the network of the swarm`,
    member_pending: $localize`:@@featureContainerSwarm-reasonMemberPending:The server is still joining the network`,
    policy_pending: $localize`:@@featureContainerSwarm-reasonPolicyPending:The servers are taking over the traffic rules of the network`,
    server_unreachable: $localize`:@@featureContainerSwarm-reasonServerUnreachable:The server does not answer`,
    docker_missing: $localize`:@@featureContainerSwarm-reasonDocker:Docker does not run on the server`,
    foreign_swarm: $localize`:@@featureContainerSwarm-reasonForeign:The server is in a swarm that was set up outside of the console`,
    nftables_backend: $localize`:@@featureContainerSwarm-reasonNftables:Docker uses its nftables backend, which does not support swarms`,
    live_restore: $localize`:@@featureContainerSwarm-reasonLiveRestore:Docker's live restore is on, which does not work with swarms`,
    ports_in_use: $localize`:@@featureContainerSwarm-reasonPorts:Ports 2377, 7946 or 4789 are used by another program`,
    address_conflict: $localize`:@@featureContainerSwarm-reasonAddress:The addresses of the swarm are already used on the server`,
    join_failed: $localize`:@@featureContainerSwarm-reasonJoinFailed:Joining failed`,
    leave_failed: $localize`:@@featureContainerSwarm-reasonLeaveFailed:Leaving failed`,
    change_failed: $localize`:@@featureContainerSwarm-reasonChangeFailed:The change could not be applied`,
    node_down: $localize`:@@featureContainerSwarm-reasonNodeDown:The other servers do not reach this one`,
    no_majority: $localize`:@@featureContainerSwarm-reasonNoMajority:The server answers, but the managers have no majority`,
    recovering: $localize`:@@featureContainerSwarm-reasonRecovering:The swarm is being started again with this server`,
    rejoin_pending: $localize`:@@featureContainerSwarm-reasonRejoin:The swarm was recovered without this server: it joins again as soon as it answers`,
    recovery_unfinished: $localize`:@@featureContainerSwarm-reasonRecoveryUnfinished:A recovery did not finish: the server joins again once it reaches the swarm`,
  };
}

export function warningText(warning: SwarmWarning, swarm: Pick<SwarmDetail, 'recommendedManagers'>): string {
  switch (warning) {
    case 'single_manager':
      return $localize`:@@featureContainerSwarm-warnSingleManager:The swarm has only one manager: without it nothing can be changed. ${swarm.recommendedManagers}:count: managers are recommended.`;
    case 'even_managers':
      return $localize`:@@featureContainerSwarm-warnEvenManagers:An even number of managers tolerates no more failures than one less. ${swarm.recommendedManagers}:count: managers are recommended.`;
    case 'majority_at_risk':
      return $localize`:@@featureContainerSwarm-warnMajorityAtRisk:If one more manager fails, the swarm cannot be managed any more.`;
    case 'majority_lost':
      return $localize`:@@featureContainerSwarm-warnMajorityLost:The managers have lost their majority. Containers keep running, but nothing can be changed, and containers that fail are not started on another server.`;
    case 'no_manager':
      return $localize`:@@featureContainerSwarm-warnNoManager:No manager answers, so nothing can be changed. Containers on servers that are on keep running. Check the managers and start those that are off.`;
    case 'managers_rejoining':
      return $localize`:@@featureContainerSwarm-warnManagersRejoining:The swarm was recovered and works. Managers from before are still missing. They join again as soon as they answer.`;
    case 'last_manager_ending':
      return $localize`:@@featureContainerSwarm-warnLastManagerEnding:The service of the last manager was cancelled. Make another server a manager.`;
  }
}

export function hintText({ code, service, value }: SwarmStackHint): string {
  switch (code) {
    case 'ignored_option':
      return $localize`:@@featureContainerSwarm-hintIgnored:${service}:service:: swarms ignore ${value}:option:.`;
    case 'build_unsupported':
      return $localize`:@@featureContainerSwarm-hintBuild:${service}:service:: images are not built, use one from a registry.`;
    case 'stop_first':
      return $localize`:@@featureContainerSwarm-hintStopFirst:${service}:service:: the old container stops before the new one starts, so that both never use the same data.`;
    case 'short_grace':
      return $localize`:@@featureContainerSwarm-hintShortGrace:${service}:service:: a stop grace period of ${value}:duration: may be too short to write all data. Two minutes are recommended.`;
    case 'unlocked_volume':
      return $localize`:@@featureContainerSwarm-hintUnlockedVolume:${service}:service:: the driver of ${value}:volume: is unknown. The service stays on one server, but Decabill cannot check the data.`;
  }
}

/** Services Swarm does not start again, with what helps. */
export function stoppedServicesText({ stoppedServices }: Pick<SwarmStack, 'stoppedServices'>): string {
  const services = stoppedServices.join(', ');

  return services
    ? $localize`:@@featureContainerSwarm-stackStopped:${services}:services: failed as often as max_attempts allows and stays stopped. Redeploy the stack to start it.`
    : '';
}

/** State of a stack; a deployed one whose services gave up is not fine. */
export function stackState(stack: Pick<SwarmStack, 'state' | 'stoppedServices'>): FpcTableState {
  const text = stack.state === 'deployed' ? stoppedServicesText(stack) : '';

  return text ? { label: text, tone: 'danger' } : stackStates()[stack.state];
}

/** Another add-on manages it: read-only here. */
export function ownedText(owner: ContainerManagerOwner): string {
  return $localize`:@@featureContainerManager-ownedTitle:Managed by ${owner.label}:module:. Change it there.`;
}

/** What happened, by change kind. */
export function changeKindLabels(): Record<string, string> {
  return {
    'swarm.create': $localize`:@@featureContainerSwarm-kindSwarmCreate:Swarm defined`,
    'swarm.update': $localize`:@@featureContainerSwarm-kindSwarmUpdate:Swarm edited`,
    'swarm.dissolve': $localize`:@@featureContainerSwarm-kindSwarmDissolve:Dissolving requested`,
    'swarm.start': $localize`:@@featureContainerSwarm-kindSwarmStart:Swarm started`,
    'swarm.unreachable': $localize`:@@featureContainerSwarm-kindSwarmUnreachable:Swarm unreachable`,
    'swarm.recover': $localize`:@@featureContainerSwarm-kindSwarmRecover:Recovery requested`,
    'swarm.recovered': $localize`:@@featureContainerSwarm-kindSwarmRecovered:Swarm recovered`,
    'node.rejoins': $localize`:@@featureContainerSwarm-kindNodeRejoins:Former manager joins again`,
    'node.join': $localize`:@@featureContainerSwarm-kindNodeJoin:Server added`,
    'node.joined': $localize`:@@featureContainerSwarm-kindNodeJoined:Server joined`,
    'node.update': $localize`:@@featureContainerSwarm-kindNodeUpdate:Server change requested`,
    'node.changed': $localize`:@@featureContainerSwarm-kindNodeChanged:Server changed`,
    'node.leave': $localize`:@@featureContainerSwarm-kindNodeLeave:Leaving requested`,
    'node.left': $localize`:@@featureContainerSwarm-kindNodeLeft:Server left`,
    'node.failed': $localize`:@@featureContainerSwarm-kindNodeFailed:Server has a problem`,
    'node.ready': $localize`:@@featureContainerSwarm-kindNodeReady:Server is back`,
    'node.unreachable': $localize`:@@featureContainerSwarm-kindNodeUnreachable:Server unreachable`,
    'stack.create': $localize`:@@featureContainerSwarm-kindStackCreate:Stack added`,
    'stack.update': $localize`:@@featureContainerSwarm-kindStackUpdate:Stack edited`,
    'stack.limits': $localize`:@@featureContainerSwarm-kindStackLimits:Limits of a stack changed`,
    'stack.redeploy': $localize`:@@featureContainerSwarm-kindStackRedeploy:Redeployment requested`,
    'stack.remove': $localize`:@@featureContainerSwarm-kindStackRemove:Removal of a stack requested`,
    'stack.deployed': $localize`:@@featureContainerSwarm-kindStackDeployed:Stack deployed`,
    'stack.removed': $localize`:@@featureContainerSwarm-kindStackRemoved:Stack removed`,
    'stack.removing': $localize`:@@featureContainerSwarm-kindStackRemoving:Removal waits for containers`,
    'stack.blocked': $localize`:@@featureContainerSwarm-kindStackBlocked:Stack waits for its data`,
    'volume.take_over': $localize`:@@featureContainerSwarm-kindVolumeTakeOver:Taking over earlier data requested`,
    'volume.start_empty': $localize`:@@featureContainerSwarm-kindVolumeStartEmpty:Empty start confirmed`,
    'volume.accept': $localize`:@@featureContainerSwarm-kindVolumeAccept:Outdated data confirmed`,
    'volume.move': $localize`:@@featureContainerSwarm-kindVolumeMove:Move of a volume requested`,
    'volume.move_cancel': $localize`:@@featureContainerSwarm-kindVolumeMoveCancel:Move of a volume cancelled`,
    'volume.delete': $localize`:@@featureContainerSwarm-kindVolumeDelete:Data of a volume deleted`,
    'volume.deleted': $localize`:@@featureContainerSwarm-kindVolumeDeleted:Large data of a volume deleted completely`,
    'volume.created': $localize`:@@featureContainerSwarm-kindVolumeCreated:Volume created`,
    'volume.accepted': $localize`:@@featureContainerSwarm-kindVolumeAccepted:Outdated data is used`,
    'volume.started_empty': $localize`:@@featureContainerSwarm-kindVolumeStartedEmpty:Volume started empty`,
    'volume.taken_over': $localize`:@@featureContainerSwarm-kindVolumeTakenOver:Earlier data taken over`,
    'volume.moved': $localize`:@@featureContainerSwarm-kindVolumeMoved:Volume moved`,
    'volume.waiting': $localize`:@@featureContainerSwarm-kindVolumeWaiting:Volume waits for its server`,
    'volume.missing': $localize`:@@featureContainerSwarm-kindVolumeMissing:Data of a volume is missing`,
    'volume.outdated': $localize`:@@featureContainerSwarm-kindVolumeOutdated:Data of a volume is outdated`,
    'volume.failed': $localize`:@@featureContainerSwarm-kindVolumeFailed:Volume has a problem`,
    'volume.question': $localize`:@@featureContainerSwarm-kindVolumeQuestion:Volume needs a decision`,
    'volume.ready': $localize`:@@featureContainerSwarm-kindVolumeReady:Volume is ready again`,
    'service.scale': $localize`:@@featureContainerSwarm-kindServiceScale:Service scaled`,
    'service.restart': $localize`:@@featureContainerSwarm-kindServiceRestart:Service restarted`,
  };
}

/** Server or stack a history entry is about. */
export function changeSubject({ details }: SwarmChange): string {
  if (details['volume']) {
    return details['node'] ? `${details['volume']} (${details['node']})` : String(details['volume']);
  }

  return String(details['node'] ?? details['stack'] ?? details['name'] ?? '');
}

export function serverName(server: Pick<SwarmNode | SwarmServerOption, 'name' | 'hostname' | 'subscriptionNumber'>) {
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
      return $localize`:@@featureContainerSwarm-recoveryWorking:The managers reach each other again. The swarm goes on by itself shortly.`;
    case 'enough_managers':
      return $localize`:@@featureContainerSwarm-recoveryEnough:Enough managers answer to go on together, but they do not reach each other. Check their network connection.`;
    case 'no_manager':
      return $localize`:@@featureContainerSwarm-recoveryNoManager:No manager answers that could start the swarm again. Start at least one of them.`;
    case 'recovering':
      return $localize`:@@featureContainerSwarm-recoveryRunning:The swarm is being recovered.`;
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
  CONTAINER_SWARM_IN_USE: $localize`:@@featureContainerSwarm-errorInUse:This is the only server of the swarm. Dissolve the swarm instead.`,
  CONTAINER_SWARM_NOT_RUNNING: $localize`:@@featureContainerSwarm-errorNotRunning:No manager of the swarm answers.`,
  CONTAINER_SWARM_LAST_MANAGER: $localize`:@@featureContainerSwarm-errorLastManager:This is the last manager. Make another server a manager first.`,
  CONTAINER_SWARM_MAJORITY: $localize`:@@featureContainerSwarm-errorMajority:Without this manager, the others would have no majority. Wait until all managers answer and role changes are done.`,
  CONTAINER_SWARM_MANAGER_DOWN: $localize`:@@featureContainerSwarm-errorManagerDown:This manager does not answer. Wait until it is back, and remove it without the server only if it never comes back.`,
  CONTAINER_SWARM_FORMER_MANAGER: $localize`:@@featureContainerSwarm-errorFormerManager:This manager is from before a recovery of the swarm. Removed now, it could go on as a second swarm.`,
  CONTAINER_SWARM_RECOVERING: $localize`:@@featureContainerSwarm-errorRecovering:The swarm is being recovered. Try again when that is done.`,
  CONTAINER_SWARM_RECOVERY_REFUSED: $localize`:@@featureContainerSwarm-errorRecoveryRefused:The swarm cannot be recovered with this server now.`,
  CONTAINER_SWARM_RECOVERY_CONFIRM: $localize`:@@featureContainerSwarm-errorRecoveryConfirm:The state of the managers has changed. Check it and confirm again.`,
  CONTAINER_SWARM_SERVICE_TAKEN: $localize`:@@featureContainerSwarm-errorServiceTaken:A server is already in a swarm.`,
  CONTAINER_SWARM_TOO_MANY_PORTS: $localize`:@@featureContainerSwarm-errorTooManyPorts:The stacks of a swarm can publish 500 ports together at most.`,
  CONTAINER_SWARM_LIMIT_REACHED: $localize`:@@featureContainerSwarm-errorLimitReached:The limit for this has been reached.`,
  CONTAINER_COMPOSE_TOO_LARGE: $localize`:@@featureContainerManager-errorComposeTooLarge:The compose file or the .env file is too large.`,
  CONTAINER_COMPOSE_TOO_COMPLEX: $localize`:@@featureContainerManager-errorComposeTooComplex:The compose file is too complex. Use fewer YAML references, services or list entries.`,
  CONTAINER_COMPOSE_BUSY: $localize`:@@featureContainerManager-errorComposeBusy:Too many compose files are being read at the moment. Try again shortly.`,
  CONTAINER_MANAGER_SWARM_TASK: $localize`:@@featureContainerSwarm-errorTask:This container belongs to a swarm. Change its service there.`,
  CONTAINER_MANAGER_COMPOSE_CONTAINER: $localize`:@@featureContainerSwarm-errorComposeContainer:This container belongs to a compose project. Change its limits there.`,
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

  return known ?? message ?? $localize`:@@featureContainerSwarm-errorUnexpected:The request failed. Try again.`;
}
