/** Navigation entry id of the customer and admin "Swarms" pages. */
export const SWARM_NAVIGATION_ENTRY_ID = 'swarms';
export const SWARM_NAVIGATION_ICON = 'hexagon';
export const SWARM_RECONCILE_JOB = 'reconcile-swarms';
export const SWARM_INTERCONNECT_MODULE_KEY = 'interconnect';

/**
 * `planned`: nothing touched yet. `starting`: being created on the first two servers. `degraded`: runs, but a node is
 * missing. `unreachable`: no manager answers, or the managers lost their majority. `recovering`: one manager starts the
 * swarm again on its own, because somebody asked for it.
 */
export const SWARM_STATES = [
  'planned',
  'starting',
  'active',
  'degraded',
  'unreachable',
  'recovering',
  'failed',
  'dissolving',
] as const;
export type SwarmState = (typeof SWARM_STATES)[number];

export const SWARM_ROLES = ['manager', 'worker'] as const;
export type SwarmRole = (typeof SWARM_ROLES)[number];

export const SWARM_AVAILABILITIES = ['active', 'drain'] as const;
export type SwarmAvailability = (typeof SWARM_AVAILABILITIES)[number];

/** `waiting`: something is missing on the server (see the reason). */
export const SWARM_NODE_STATES = [
  'planned',
  'waiting',
  'joining',
  'ready',
  'leaving',
  'failed',
  'unreachable',
] as const;
export type SwarmNodeState = (typeof SWARM_NODE_STATES)[number];

/** Node states in which the server is (or may be) part of the Docker swarm. */
export const SWARM_JOINED_STATES: readonly SwarmNodeState[] = ['ready', 'leaving', 'unreachable'];

/** `blocked`: a volume waits for its server or for a decision; the running version stays as it is. */
export const SWARM_STACK_STATES = ['pending', 'deploying', 'deployed', 'blocked', 'failed', 'removing'] as const;
export type SwarmStackState = (typeof SWARM_STACK_STATES)[number];

/** Why a node waits or failed (localized by the console). */
export const SWARM_NODE_REASONS = [
  'provisioning',
  'suspended',
  'containers_missing',
  'interconnect_missing',
  'waiting_for_nodes',
  'not_member',
  'member_pending',
  'policy_pending',
  'server_unreachable',
  'docker_missing',
  'foreign_swarm',
  'nftables_backend',
  'live_restore',
  'ports_in_use',
  'address_conflict',
  'join_failed',
  'leave_failed',
  'change_failed',
  'node_down',
  /** Answers as a manager, but the managers have no majority. */
  'no_majority',
  /** The swarm is started again from this manager. */
  'recovering',
  /** A manager from before the swarm was recovered: it leaves and joins again once it answers. */
  'rejoin_pending',
  /** A recovery with this server did not finish: it may run as a swarm of its own, so it has to join again as well. */
  'recovery_unfinished',
] as const;
export type SwarmNodeReason = (typeof SWARM_NODE_REASONS)[number];

/** What such a manager knows may be outdated: it never speaks for the swarm until Docker has taken it back. */
export function isFormerManager({ reason }: { reason: string | null }): boolean {
  return reason === 'rejoin_pending' || reason === 'recovery_unfinished';
}

export const SWARM_WARNINGS = [
  'single_manager',
  'even_managers',
  'majority_at_risk',
  'majority_lost',
  'no_manager',
  'managers_rejoining',
  'last_manager_ending',
] as const;
export type SwarmWarning = (typeof SWARM_WARNINGS)[number];

/** Ports Docker uses between the nodes. */
export const SWARM_MANAGEMENT_PORT = 2377;
export const SWARM_GOSSIP_PORT = 7946;
export const SWARM_DATA_PORT = 4789;
export const SWARM_PORTS = [
  { protocol: 'tcp', portFrom: SWARM_MANAGEMENT_PORT, portTo: SWARM_MANAGEMENT_PORT },
  { protocol: 'tcp', portFrom: SWARM_GOSSIP_PORT, portTo: SWARM_GOSSIP_PORT },
  { protocol: 'udp', portFrom: SWARM_GOSSIP_PORT, portTo: SWARM_GOSSIP_PORT },
  { protocol: 'udp', portFrom: SWARM_DATA_PORT, portTo: SWARM_DATA_PORT },
] as const;

/** Bytes the overlay networks add to each packet (VXLAN over IPv4). */
export const SWARM_OVERLAY_OVERHEAD = 50;
export const SWARM_SUBNET_PREFIX = 24;
/** Overlay network of every swarm that stacks and single containers can join. */
export const SWARM_DEFAULT_NETWORK = 'swarm-shared';

/**
 * Overlay networks add-ons share between their stacks and with containers on single servers: created with the first
 * stack that expects them.
 */
export const SWARM_MODULE_NETWORK_PATTERN = /^decabill-swarm-[a-z0-9][a-z0-9-]{0,40}$/;

export const SWARM_HOST_DIR = '/etc/decabill/swarm';
/** Holds the Decabill id of the swarm the host was put into (tells own swarms from foreign ones). */
export const SWARM_MARKER_FILE = `${SWARM_HOST_DIR}/id`;
/** There while a manager starts the swarm again on its own. */
export const SWARM_RECOVERY_FILE = `${SWARM_HOST_DIR}/recovery`;
/** Start time of Docker and the containers that ran before it is restarted for a recovery. */
export const SWARM_RECOVERY_CONTAINERS_FILE = `${SWARM_HOST_DIR}/recovery-containers`;
export const SWARM_GUARD_FILE = `${SWARM_HOST_DIR}/guard.nft`;
export const SWARM_GUARD_TABLE = 'decabill_swarm';
export const SWARM_GUARD_UNIT = 'decabill-swarm-guard.service';

export const MAX_SWARMS_PER_CUSTOMER = 20;
export const MAX_SWARM_NODES = 50;
export const MAX_SWARM_STACKS = 50;
export const MAX_SWARM_REPLICAS = 1000;
/** Published ports of one stack and of all stacks of a swarm together. */
export const MAX_SWARM_PUBLISHED_PORTS = 500;
export const SWARM_NAME_PATTERN = /^[\p{L}\p{N}][\p{L}\p{N} _.,:()/+-]*$/u;

/** Swarm object ids (nodes, services, tasks, networks) are base 36. */
export const SWARM_OBJECT_ID_PATTERN = /^[a-z0-9]{20,30}$/;

export const SWARM_IN_USE_CODE = 'CONTAINER_SWARM_IN_USE';
export const SWARM_NOT_RUNNING_CODE = 'CONTAINER_SWARM_NOT_RUNNING';
export const SWARM_LAST_MANAGER_CODE = 'CONTAINER_SWARM_LAST_MANAGER';
/** Without this manager, the others would have no majority (or it is not known yet whether they have one). */
export const SWARM_MAJORITY_CODE = 'CONTAINER_SWARM_MAJORITY';
/** A manager has to answer to become a worker. */
export const SWARM_MANAGER_DOWN_CODE = 'CONTAINER_SWARM_MANAGER_DOWN';
/** Taken off the list without having left, a manager from before a recovery could go on as a second swarm. */
export const SWARM_FORMER_MANAGER_CODE = 'CONTAINER_SWARM_FORMER_MANAGER';
export const SWARM_RECOVERING_CODE = 'CONTAINER_SWARM_RECOVERING';
/** The swarm cannot be recovered (now): `reason` says why. */
export const SWARM_RECOVERY_REFUSED_CODE = 'CONTAINER_SWARM_RECOVERY_REFUSED';
/** The answer lists the managers that are given up; `confirm` stands for them. */
export const SWARM_RECOVERY_CONFIRM_CODE = 'CONTAINER_SWARM_RECOVERY_CONFIRM';
export const SWARM_SERVICE_TAKEN_CODE = 'CONTAINER_SWARM_SERVICE_TAKEN';
export const SWARM_PORT_IN_USE_CODE = 'CONTAINER_SWARM_PORT_IN_USE';
export const SWARM_TOO_MANY_PORTS_CODE = 'CONTAINER_SWARM_TOO_MANY_PORTS';
export const SWARM_LIMIT_REACHED_CODE = 'CONTAINER_SWARM_LIMIT_REACHED';

export const SWARM_NOTICE_NODE = 'container_manager.swarm_node_problem';
export const SWARM_NOTICE_STACK = 'container_manager.swarm_stack_failed';
export const SWARM_NOTICE_UNREACHABLE = 'container_manager.swarm_unreachable';
export const SWARM_NOTICE_MAJORITY = 'container_manager.swarm_majority_at_risk';
export const SWARM_NOTICE_RECOVERED = 'container_manager.swarm_recovered';
export const SWARM_NOTICE_STARTED = 'container_manager.swarm_started';
