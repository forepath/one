import type { FpcTableState } from '@forepath/shared/frontend/ui-components';

import type {
  ContainerManagerContainer,
  ContainerManagerNetwork,
  ContainerManagerResourceRef,
  ContainerManagerResourceType,
  ContainerManagerResourcesResponse,
} from '../container-manager.types';

/** One row of the resource list (left column) or of a related-resources list (details). */
export interface ResourceRow {
  ref: ContainerManagerResourceRef;
  title: string;
  meta: string;
  /** Short value on the right (CPU, size). */
  aside: string | null;
  /** Counter at the row end (running / all containers of a Compose project). */
  count?: string | null;
  state: FpcTableState | null;
  /** Lower-case text the search matches against. */
  haystack: string;
}

export interface ResourceGroup {
  type: ContainerManagerResourceType;
  title: string;
  rows: ResourceRow[];
}

export type ContainerStatusKind = 'running' | 'restarting' | 'paused' | 'stopped' | 'unknown';

export const TYPE_ORDER: ContainerManagerResourceType[] = ['compose', 'container', 'image', 'volume', 'network'];

export function formatBytes(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) {
    return '-';
  }

  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let size = Math.max(0, value);
  let unitIndex = 0;

  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024;
    unitIndex += 1;
  }

  return `${size.toFixed(unitIndex === 0 ? 0 : 1)} ${units[unitIndex]}`;
}

export function formatPercent(value: number | null | undefined): string {
  return value == null || Number.isNaN(value) ? '-' : `${value.toFixed(1)}%`;
}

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

/**
 * The searchable resource groups of the left column (compose projects, containers, images, volumes, networks);
 * groups without matches are left out. Pure; exported for tests.
 */
export function buildResourceGroups(
  resources: ContainerManagerResourcesResponse | null,
  query: string,
  rowOf: (type: ContainerManagerResourceType, entry: unknown) => ResourceRow,
  titles: Record<ContainerManagerResourceType, string>,
): ResourceGroup[] {
  if (!resources) return [];

  const entries: Record<ContainerManagerResourceType, unknown[]> = {
    compose: resources.composeProjects,
    container: resources.containers,
    image: resources.images,
    volume: resources.volumes,
    network: resources.networks,
  };
  const term = query.trim().toLowerCase();

  return TYPE_ORDER.flatMap((type) => {
    const rows = entries[type].map((entry) => rowOf(type, entry));
    const matching = term ? rows.filter((row) => row.haystack.includes(term)) : rows;

    return matching.length > 0 ? [{ type, title: titles[type], rows: matching }] : [];
  });
}

/** `.env` text with each value replaced by dots; comments, blank lines and keys stay as they are. */
export function maskEnvValues(env: string): string {
  return env
    .split('\n')
    .map((line) =>
      /^\s*#/.test(line) || !line.includes('=') ? line : `${line.slice(0, line.indexOf('=') + 1)}••••••••`,
    )
    .join('\n')
    .trimEnd();
}
