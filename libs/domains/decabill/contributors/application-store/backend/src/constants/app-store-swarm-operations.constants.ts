import type { AppStoreSwarmInstallation } from '../types/app-store-installation.types';
import type { AppInstallationStatusCode } from '../types/application-store.types';

/** Kept alive while a step is made; a process that stopped is replaced after it. */
export const LEASE_SECONDS = 3 * 60;

export const HEARTBEAT_MS = 45_000;

export const STEP_TIMEOUT_MS = 10 * 60_000;

/** Images are downloaded in this time as well. */
export const SETTLE_LIMIT_MS = 15 * 60_000;

/** The swarm finishes its current work first, then the data can be deleted. */
export const DELETE_LIMIT_MS = 3 * 60_000;

/** What looks wrong is looked at again after this time: containers are replaced in normal operation as well. */
export const SECOND_LOOK_MS = 10_000;

/** Services need a moment after a swarm became active: what did not run is looked at with every job for this long. */
export const RETURN_MS = 3 * 60_000;

export const POLL_MS = 5_000;

/** A round over all swarms of a tenant waits this long for the slowest. */
export const ROUND_MS = 5_000;

/** The process that took a request follows it for this long, then the job does. */
export const FOLLOW_MS = 20 * 60_000;

/** A request and its operation are saved together: without one, a status that says it is being changed is an old one. */
export const STALE_MS = 5 * 60_000;

export const CHANGING_STATUSES: readonly AppStoreSwarmInstallation['status'][] = [
  'queued',
  'waiting',
  'installing',
  'updating',
  'removing',
];

/** What an application gets over on its own. A failed change stays one, even when the version before runs. */
export const PASSING_STATUS_CODES: readonly AppInstallationStatusCode[] = [
  'waiting_swarm',
  'waiting_volumes',
  'services_missing',
  'services_down',
  'web_entry_missing',
  'web_entry_problem',
];

/** Access was checked with the request. */
export const SYSTEM_ACTOR = { asAdmin: true } as const;

/**
 * When a service counts as broken: it ended this often with an error, and it goes on like that for this long while
 * everything else of the application runs. Many applications end a few times until their database accepts connections:
 * of the templates of the official repository up to 12 times within two minutes, on a fast machine.
 */
export const CRASH_FAILURES = 5;

export const CRASH_LIMIT_MS = 5 * 60_000;

/** Everything it could wait for ran already before the change. */
export const CRASH_LIMIT_ALONE_MS = 2 * 60_000;

/** Sentences about what an operation waits for. */
export const WAITING_MESSAGES = {
  waiting_swarm: 'The swarm does not run or does not answer. The application follows as soon as it does.',
  waiting_store: 'No server of the swarm has the Application Store. The change is made as soon as one has it.',
  waiting_suspended: 'The servers of the swarm with the Application Store are suspended.',
  waiting_volumes: 'A volume of the application waits for your decision in the volumes of the swarm.',
  waiting_server: 'The server with the data of the application is not available.',
  waiting_deploy: 'The change is handed over to Docker.',
} as const satisfies Partial<Record<AppInstallationStatusCode, string>>;
