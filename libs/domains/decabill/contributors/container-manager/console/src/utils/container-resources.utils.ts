import { COMPOSE_NAME_PATTERN, RESOURCE_TYPES } from '../constants/container-manager.constants';
import type {
  ContainerStatusKind,
  ResourceGroup,
  ResourceRow,
  ResourceRows,
} from '../types/container-manager-tab.types';
import type {
  ContainerManagerComposeProject,
  ContainerManagerContainer,
  ContainerManagerNetwork,
  ContainerManagerResourceRef,
  ContainerManagerResourcesResponse,
  ContainerManagerResourceType,
} from '../types/container-manager.types';

/** Docker's state / status text → one of the console's container states. */
export function containerStatusKind(
  container: Pick<ContainerManagerContainer, 'state' | 'status'>,
): ContainerStatusKind {
  const state = (container.state ?? '').trim().toLowerCase();

  if (state === 'running' || state === 'restarting' || state === 'paused') return state;

  if (['created', 'exited', 'dead', 'removing'].includes(state)) return 'stopped';

  const status = (container.status ?? '').trim().toLowerCase();

  if (/^up\b/.test(status)) return 'running';

  if (/\brestart/.test(status)) return 'restarting';

  if (/\bpaused\b/.test(status)) return 'paused';

  return state || status ? 'stopped' : 'unknown';
}

export function isRunning(container: Pick<ContainerManagerContainer, 'state' | 'status'>): boolean {
  return containerStatusKind(container) === 'running';
}

/**
 * Docker timestamps (`2026-05-13 02:21:49 +0000 UTC` from `image ls`, RFC 3339 from `inspect`) as a Date; null when
 * missing or unparsable.
 */
export function parseDockerDate(value: string | null | undefined): Date | null {
  if (!value) return null;

  const normalized = value
    .trim()
    .replace(/^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2}(?:\.\d+)?) ([+-]\d{2})(\d{2})(?: [A-Z]{2,5})?$/, '$1T$2$3:$4');
  const date = new Date(normalized);

  return Number.isNaN(date.getTime()) || date.getFullYear() < 1971 ? null : date;
}

/** Networks without a route out of the host: Docker's `internal` networks and the `none` network. */
export function isInternalNetwork(network: Pick<ContainerManagerNetwork, 'internal' | 'driver' | 'name'>): boolean {
  return network.internal || network.driver === 'null' || network.name === 'none';
}

/** Short image id (`sha256:` prefix dropped, 12 characters) as Docker prints it. */
export function shortImageId(id: string): string {
  return id.replace(/^sha256:/, '').slice(0, 12);
}

/** Projects that were started from several files can only be deployed again or removed here. */
export function isComposeEditable({ configFiles }: Pick<ContainerManagerComposeProject, 'configFiles'>): boolean {
  return configFiles.length <= 1;
}

/** A project of an add-on is removed there, unless the add-on does not know it any more. */
export function isComposeRemovable({ owner }: Pick<ContainerManagerComposeProject, 'owner'>): boolean {
  return !owner || !!owner.leftOver;
}

export function isComposeNameValid(name: string): boolean {
  return COMPOSE_NAME_PATTERN.test(name.trim());
}

/** Groups of the list, in a fixed order. Those without matches are left out. */
export function buildResourceGroups(
  rows: ResourceRows | null,
  query: string,
  titles: Record<ContainerManagerResourceType, string>,
): ResourceGroup[] {
  if (!rows) return [];

  const term = query.trim().toLowerCase();

  return RESOURCE_TYPES.flatMap((type) => {
    const matching = term ? rows[type].filter(({ haystack }) => haystack.includes(term)) : rows[type];

    return matching.length > 0 ? [{ type, title: titles[type], rows: matching }] : [];
  });
}

/** Rows of the resources with these ids, in the order of the list. */
export function pickRows(
  rows: ResourceRows | null,
  type: ContainerManagerResourceType,
  ids: readonly string[],
): ResourceRow[] {
  return rows?.[type].filter(({ ref }) => ids.includes(ref.id)) ?? [];
}

/** Names of the volumes that a container mounts. */
export function mountedVolumeNames({ mounts }: Pick<ContainerManagerContainer, 'mounts'>): string[] {
  return (mounts ?? []).flatMap(({ type, name }) => (type === 'volume' && name ? [name] : []));
}

/** Ids of networks that are known by their names. */
export function networkIdsByName(
  resources: Pick<ContainerManagerResourcesResponse, 'networks'> | null,
  names: readonly string[] = [],
): string[] {
  return (resources?.networks ?? []).filter(({ name }) => names.includes(name)).map(({ id }) => id);
}

/** The image of a container, when it is listed. */
export function findImageRef(
  resources: Pick<ContainerManagerResourcesResponse, 'images'> | null,
  imageId: string | null | undefined,
): ContainerManagerResourceRef | null {
  return imageId && resources?.images.some(({ id }) => id === imageId) ? { type: 'image', id: imageId } : null;
}

/** A compose project, when it is listed. */
export function findComposeRef(
  resources: Pick<ContainerManagerResourcesResponse, 'composeProjects'> | null,
  name: string | null | undefined,
): ContainerManagerResourceRef | null {
  return name && resources?.composeProjects.some((project) => project.name === name)
    ? { type: 'compose', id: name }
    : null;
}
