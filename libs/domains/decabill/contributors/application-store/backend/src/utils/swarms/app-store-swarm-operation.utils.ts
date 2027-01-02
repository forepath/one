import type { SwarmServiceRuntime } from '@decabill/container-manager-api';

import {
  CRASH_FAILURES,
  CRASH_LIMIT_MS,
  CRASH_LIMIT_ALONE_MS,
  WAITING_MESSAGES,
} from '../../constants/app-store-swarm-operations.constants';
import type {
  SwarmOperationProgress,
  SwarmAppHealth,
  ServiceWatch,
  SwarmCrashWatch,
  SwarmAppStatus,
} from '../../types/app-store-swarm-operation.types';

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
  const ago = (time: string | undefined): number => now - Date.parse(time ?? '');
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
