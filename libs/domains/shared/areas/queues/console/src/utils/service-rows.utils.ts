import type { QueueServiceState, QueuesOverview, ServiceWaitingLine } from '@forepath/queues-api';

/** One line of the services: a single service, or many of the same kind together. */
export interface ServiceRow {
  id: string;
  name: string;
  label: string | null;
  role: string | null;
  hostname: string | null;
  version: string | null;
  state: QueueServiceState;
  lastSeenAt: string | null;
  unreachableSince: string | null;
  problem: string | null;
  waitingLines: readonly ServiceWaitingLine[];
  group: { online: number; offline: number } | null;
}

export function toServiceRows({ services, groups }: Pick<QueuesOverview, 'services' | 'groups'>): ServiceRow[] {
  return [
    ...services.map(({ serviceName, ...service }) => ({ ...service, name: serviceName, group: null })),
    ...groups
      .filter(({ online, offline }) => online + offline > 0)
      .map(
        ({ name, online, offline }): ServiceRow => ({
          id: `group:${name}`,
          name,
          label: null,
          role: null,
          hostname: null,
          version: null,
          state: offline > 0 ? 'limited' : 'online',
          lastSeenAt: null,
          unreachableSince: null,
          problem: null,
          waitingLines: [],
          group: { online, offline },
        }),
      ),
  ];
}
