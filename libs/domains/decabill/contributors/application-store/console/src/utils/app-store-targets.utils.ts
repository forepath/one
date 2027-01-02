import type {
  AppInstallation,
  AppStoreHostOptions,
  AppStorePlace,
  AppStoreSwarmOverview,
  AppTarget,
  AppTemplate,
  PortMode,
} from '../types/application-store.types';

/** Port modes of swarms: published ports are reachable on every server, so there is nothing in between. */
const SWARM_PORT_MODES: readonly PortMode[] = ['private', 'public'];

/** Where an application, version or template can run (older versions of the API do not say it). */
export function targetsOf({ targets }: { targets?: AppTarget[] }): AppTarget[] {
  return targets?.length ? targets : ['server'];
}

export function targetOf(place: AppStorePlace): AppTarget {
  return 'swarmId' in place ? 'swarm' : 'server';
}

export function placeOf({
  subscriptionId,
  itemId,
  swarm,
}: Pick<AppInstallation, 'subscriptionId' | 'itemId' | 'swarm'>): AppStorePlace {
  return swarm ? { swarmId: swarm.id } : { subscriptionId: subscriptionId ?? '', itemId: itemId ?? '' };
}

/** `sub/item` or `swarm/<id>`, for selects. */
export function placeKey(place: AppStorePlace | null): string {
  if (!place) return '';

  return 'swarmId' in place ? `swarm/${place.swarmId}` : `${place.subscriptionId}/${place.itemId}`;
}

/** The template as it applies to a swarm: ports are private or public, and never public without the template saying so. */
export function swarmTemplate(template: AppTemplate): AppTemplate {
  return {
    ...template,
    ports: template.ports.map((port) => {
      const modes = SWARM_PORT_MODES.filter((mode) => mode === 'private' || port.modes.includes(mode));

      return { ...port, modes, default: modes.includes(port.default) ? port.default : 'private' };
    }),
  };
}

/** Applications join the shared network of the swarm; addresses and resources of single servers do not matter. */
export function swarmHostOptions({ swarm, suggestedName }: AppStoreSwarmOverview): AppStoreHostOptions {
  return {
    addresses: [],
    networks: [{ name: swarm.sharedNetwork, driver: 'overlay', scope: 'swarm', internal: false, project: null }],
    resources: null,
    suggestedName,
  };
}

/** The running operation only waits for the containers and can be replaced. */
export function isSettling({ pendingOperation }: Pick<AppInstallation, 'pendingOperation'>): boolean {
  return pendingOperation?.settling === true;
}

/** What can be done with an installation right now. */
export function installationActions(
  { status, pendingOperation }: Pick<AppInstallation, 'status' | 'pendingOperation'>,
  blocked: boolean,
): { change: boolean; redeploy: boolean; update: boolean; remove: boolean } {
  // An operation that waits is replaced by the next one; a waiting update can only be removed with the application,
  // and continues with other settings while it waits for its containers.
  const settling = isSettling({ pendingOperation });
  const waiting = settling || pendingOperation?.status === 'waiting' || (!pendingOperation && status === 'waiting');
  const kind = pendingOperation?.kind;
  const redeploy = kind !== 'update' && kind !== 'uninstall';
  const busy = !waiting && (!!pendingOperation || ['queued', 'installing', 'updating', 'removing'].includes(status));

  return {
    change: !blocked && !busy && (redeploy || (settling && kind === 'update')),
    redeploy: !blocked && !busy && redeploy,
    update: !blocked && !busy && !waiting,
    remove: !busy,
  };
}
