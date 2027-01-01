import type { WebRoute } from '@forepath/decabill/shared/util-app-store';

import type { SwarmStackVolumeChoiceDto } from '../../container-manager/dto/container-swarm-volume.dto';
import type { SwarmServiceRuntime } from '../../container-manager/services/container-swarm-module-api.service';
import type { AppInstallationStatusCode } from '../constants/application-store.constants';
import type { AppInstallationBindings } from '../entities/app-store-installation.entity';

/**
 * Steps of an operation in a swarm. The Containers add-on deploys stacks in the background, so an operation is
 * continued again and again until Docker is done, by any process of the platform.
 */
export type SwarmOperationPhase =
  /** Nothing was changed in the swarm yet. */
  | 'prepare'
  /** The stack is saved; Docker gets it. */
  | 'deploying'
  /** Docker has it; its services start. */
  | 'settling'
  /** It runs; update steps and web addresses. */
  | 'finishing'
  /** The previous version comes back. */
  | 'rolling_back'
  /** The stack goes. */
  | 'removing'
  /** The stack is gone; data, records, entry. */
  | 'cleaning';

export interface SwarmOperationProgress {
  phase?: SwarmOperationPhase;
  /** Start of the phase. */
  since?: string;
  /** Revision of the stack that is waited for. */
  revision?: number;
  /** Running tasks as they were last seen, and since when they are the same. */
  tasks?: string;
  tasksSince?: string;
  /** Containers that end with an error while the services start. */
  crashes?: SwarmCrashWatch;
  /** Containers that ran before the change. */
  before?: string[];
  /** Services run, as far as they will. */
  settled?: boolean;
  /** Names of the steps of an update that are done. */
  steps?: string[];
  /** Revision the stack had before the operation saved it; 0: there was none. */
  base?: number;
  /** Web addresses are taken off the entry server. */
  unrouted?: boolean;
  /** Why the previous version comes back, or why nobody waits for the services any longer. */
  failure?: string;
  /** Answers of the customer about volumes. */
  volumes?: SwarmStackVolumeChoiceDto[];
  /** Bindings of the new version of an update. */
  bindings?: AppInstallationBindings;
  /** Data to delete. */
  volumeIds?: string[];
}

/** What an operation rolls out. */
export interface SwarmOperationPlan {
  version: string;
  appVersion: string;
  values: Record<string, string>;
  outputs: Array<{ key: string; value: string; secret: boolean }>;
  composeYaml: string;
  envFile: string;
  routes: WebRoute[];
}

export interface SwarmAppHealth {
  running: number;
  wanted: number;
  /** Every service runs, one-time services have completed, Docker replaces nothing. */
  healthy: boolean;
  /** Identifies the running containers: a service that starts over and over has others every time. */
  tasks: string;
  /** Services that do not run, with their last error. */
  missing: Array<{ service: string; error: string | null }>;
}

function isMissing({ completed, running, wanted }: SwarmServiceRuntime): boolean {
  return completed === null ? running < wanted : !completed;
}

export function healthOf(services: readonly SwarmServiceRuntime[]): SwarmAppHealth {
  const lasting = services.filter(({ completed }) => completed === null);
  const missing = services.filter(isMissing);

  return {
    running: lasting.reduce((sum, service) => sum + Math.min(service.running, service.wanted), 0),
    wanted: lasting.reduce((sum, { wanted }) => sum + wanted, 0),
    healthy: services.length > 0 && missing.length === 0 && services.every(({ updating }) => !updating),
    tasks: lasting
      .flatMap(({ tasks }) => tasks)
      .sort()
      .join(' '),
    missing: missing.map(({ service, error }) => ({ service, error })),
  };
}

/** What was seen of a service since its change was handed over to Docker. */
interface ServiceWatch {
  /** Containers that ended with an error, the first and the last of them. */
  failures: number;
  first?: string;
  last?: string;
  /** Its running containers, and since when they are the same. */
  tasks: string;
  since: string;
}

export interface SwarmCrashWatch {
  /** Failed containers Docker still remembers; they are counted once. */
  known: string[];
  services: Record<string, ServiceWatch>;
}

/**
 * When a service counts as broken: it ended this often with an error, and it goes on like that for this long while
 * everything else of the application runs. Many applications end a few times until their database accepts connections:
 * of the templates of the official repository up to 12 times within two minutes, on a fast machine.
 */
export const CRASH_FAILURES = 5;
export const CRASH_LIMIT_MS = 5 * 60_000;
/** Everything it could wait for ran already before the change. */
export const CRASH_LIMIT_ALONE_MS = 2 * 60_000;
/** Without a further failure for this long it may have recovered. */
const CRASH_RECENT_MS = 2 * 60_000;

/** Adds what runs now. What had failed before the first look does not count. */
export function watchCrashes(
  services: readonly SwarmServiceRuntime[],
  before: SwarmCrashWatch | undefined,
  now: number,
): SwarmCrashWatch {
  const at = new Date(now).toISOString();

  return {
    known: services.flatMap(({ failures }) => failures),
    services: Object.fromEntries(
      services.map((service) => {
        const former = before?.services[service.service];
        const added = before ? service.failures.filter((id) => !before.known.includes(id)).length : 0;
        const tasks = isMissing(service) ? '' : service.tasks.join(' ');

        return [
          service.service,
          {
            failures: (former?.failures ?? 0) + added,
            ...(former?.first || added ? { first: former?.first ?? at } : {}),
            ...(former?.last || added ? { last: added ? at : former?.last } : {}),
            tasks,
            since: former?.tasks === tasks ? former.since : at,
          },
        ];
      }),
    ),
  };
}

/** The service that will not get running any more; null: waiting still makes sense. */
export function crashedService(
  services: readonly SwarmServiceRuntime[],
  watch: SwarmCrashWatch,
  /** Containers that ran before the change. */
  before: readonly string[],
  now: number,
): { service: string; failures: number } | null {
  const ago = (time: string | undefined) => now - Date.parse(time ?? '');
  const watched = services.map((service) => ({ ...service, watch: watch.services[service.service] as ServiceWatch }));
  const broken = watched.filter(
    ({ watch: { failures, last, tasks, since } }) =>
      failures >= CRASH_FAILURES && ago(last) < CRASH_RECENT_MS && !(tasks && ago(since) >= STABLE_AFTER_FAILURE_MS),
  );
  const others = watched.filter((service) => !broken.includes(service));
  const alone =
    before.length > 0 &&
    others.every((service) => !isMissing(service) && service.tasks.every((task) => before.includes(task)));
  const limit = alone ? CRASH_LIMIT_ALONE_MS : CRASH_LIMIT_MS;

  // Something that is still being downloaded or started may be what it waits for. What fails as well is not.
  if (
    !alone &&
    others.some((service) => service.watch.failures < 2 && (isMissing(service) || ago(service.watch.since) < limit))
  ) {
    return null;
  }

  const [worst] = broken
    .filter(({ watch: { first } }) => ago(first) >= limit)
    .sort((a, b) => b.watch.failures - a.watch.failures);

  return worst ? { service: worst.service, failures: worst.watch.failures } : null;
}

/** Containers that are the same for this long do not start over and over. */
const STABLE_MS = 10_000;
/** The same for services that ended with an error before. */
const STABLE_AFTER_FAILURE_MS = 30_000;

export const stableAfter = (watch: SwarmCrashWatch | undefined): number =>
  Object.values(watch?.services ?? {}).some(({ failures }) => failures > 0) ? STABLE_AFTER_FAILURE_MS : STABLE_MS;

/**
 * The operation only waits for its containers, nothing is being done: another one can take its place. Docker has
 * everything of it, and the installation still knows what ran before.
 */
export function onlySettles({
  status,
  progress,
}: {
  status: string;
  progress: SwarmOperationProgress | null | undefined;
}): boolean {
  return progress?.phase === 'settling' && (status === 'running' || status === 'waiting');
}

/**
 * Answers about volumes for the operation that takes the place of another one. When Docker had them already they are
 * used up: "start empty" must not be done twice.
 */
export function openAnswers(
  open: { status: string; progress: SwarmOperationProgress } | null,
): SwarmOperationProgress['volumes'] {
  return open && !onlySettles(open) ? open.progress.volumes : undefined;
}

export interface SwarmAppStatus {
  status: 'running' | 'degraded' | 'stopped';
  statusCode: AppInstallationStatusCode | null;
  statusMessage: string | null;
}

/** State of an application that is not being changed. */
export function statusOf(
  health: SwarmAppHealth,
  facts: {
    openVolumes: number;
    uncheckedServers?: readonly string[];
    web: 'ok' | 'missing' | 'problem';
    webError?: string | null;
  },
): SwarmAppStatus {
  if (health.missing.length > 0 || health.wanted === 0) {
    const down = health.running === 0;

    if (facts.openVolumes > 0) {
      return {
        status: down ? 'stopped' : 'degraded',
        statusCode: 'waiting_volumes',
        statusMessage: volumesSentence(facts.uncheckedServers),
      };
    }

    return {
      status: down ? 'stopped' : 'degraded',
      statusCode: down ? 'services_down' : 'services_missing',
      statusMessage: missingSentence(health),
    };
  }

  if (facts.web === 'ok') return { status: 'running', statusCode: null, statusMessage: null };

  return {
    status: 'degraded',
    statusCode: facts.web === 'missing' ? 'web_entry_missing' : 'web_entry_problem',
    statusMessage:
      facts.web === 'missing'
        ? 'The application runs, but the swarm has no server that receives its web addresses.'
        : facts.webError
          ? `The application runs, but its web addresses do not work: ${facts.webError}`.slice(0, 500)
          : 'The application runs, but the server that receives its web addresses has a problem.',
  };
}

/** `web ends with an error again and again (7 times). Last message of Docker: ...` */
export function crashSentence(
  { service, failures }: { service: string; failures: number },
  services: readonly SwarmServiceRuntime[],
): string {
  return (
    `${service} ends with an error again and again (${failures} times).` +
    dockerSays(services.find((entry) => entry.service === service)?.error)
  );
}

const dockerSays = (error: string | null | undefined): string =>
  error ? ` Last message of Docker: ${error.replace(/^"|"$/g, '').slice(0, 250)}` : '';

/** `web, worker are not running. Last message of Docker: ...` */
export function missingSentence({ missing }: SwarmAppHealth): string {
  if (missing.length === 0) return 'The application has no running containers.';

  const names = missing.map(({ service }) => service);
  const error = missing.find((entry) => entry.error)?.error;

  return (
    `${names.slice(0, 5).join(', ')}${names.length > 5 ? ' and others' : ''} ${names.length > 1 ? 'are' : 'is'} not running.` +
    dockerSays(error)
  );
}

/** Names the servers that are the reason for the question: once they answer, it may answer itself. */
export function volumesSentence(uncheckedServers: readonly string[] = []): string {
  if (uncheckedServers.length === 0) return WAITING_MESSAGES.waiting_volumes;

  const names = uncheckedServers.slice(0, 5).map((name) => name.slice(0, 60));
  const more = uncheckedServers.length > names.length ? ' and others' : '';

  return `A volume of the application waits for your decision in the volumes of the swarm, because earlier data could not be looked for on ${names.join(', ')}${more}: no answer. Start the server, or decide without it.`;
}

/** Sentences about what an operation waits for. */
export const WAITING_MESSAGES = {
  waiting_swarm: 'The swarm does not run or does not answer. The application follows as soon as it does.',
  waiting_store: 'No server of the swarm has the Application Store. The change is made as soon as one has it.',
  waiting_suspended: 'The servers of the swarm with the Application Store are suspended.',
  waiting_volumes: 'A volume of the application waits for your decision in the volumes of the swarm.',
  waiting_server: 'The server with the data of the application is not available.',
  waiting_deploy: 'The change is handed over to Docker.',
} as const satisfies Partial<Record<AppInstallationStatusCode, string>>;
