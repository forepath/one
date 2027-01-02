import type { DetectedRoute, NetworkHostState } from '@decabill/network-manager-api';

import { NO_INTERFACE_OWNER } from '../constants/network-owners.constants';
import type { NetworkRouteDto } from '../dto/network-overview.dto';
import type { NetworkRouteSpec } from '../types/network-entries.types';
import type { FindInterfaceOwner, ManagedEntryRow, NetworkRowOwner } from '../types/network-overview.types';

import { cidrContainsAddress } from './detect/private-networks.utils';

export function buildRouteList(
  state: NetworkHostState,
  entries: readonly ManagedEntryRow[],
  findOwner: FindInterfaceOwner = NO_INTERFACE_OWNER,
): NetworkRouteDto[] {
  const managedRoutes = entries.filter((entry) => entry.kind === 'route');

  return state.routes.map((route) => {
    const entry = managedRoutes.find((candidate) => routeMatches(candidate.spec as unknown as NetworkRouteSpec, route));

    return {
      destination: route.destination,
      gateway: route.gateway,
      device: route.device,
      metric: route.metric,
      protocol: route.protocol,
      family: route.family,
      managed: !!entry,
      entryId: entry?.id ?? null,
      // Routes on an interface of another module belong to it; a route added by hand stays removable.
      owner: entry ? (entry.owner ?? null) : route.device ? findOwner(route.device) : null,
    };
  });
}

/** Destination of a host route with its prefix length (`ip` drops a /32 or /128 suffix of host routes). */
export function routeDestination(route: Pick<DetectedRoute, 'destination' | 'family'>): string {
  return route.destination.includes('/')
    ? route.destination
    : `${route.destination}/${route.family === 'ipv4' ? 32 : 128}`;
}

/**
 * Module a new route would interfere with: its interface, the interface its gateway is reached through (most specific
 * route) or an existing route to the same destination belongs to another module. null when none does.
 */
export function resolveRouteOwner(
  spec: NetworkRouteSpec,
  state: NetworkHostState,
  findOwner: FindInterfaceOwner,
): NetworkRowOwner | null {
  const ownerOf = (device: string | null | undefined): NetworkRowOwner | null => (device ? findOwner(device) : null);
  const same = state.routes.find((route) => routeDestination(route) === spec.destination && ownerOf(route.device));

  if (same) return ownerOf(same.device);

  if (spec.interface) return ownerOf(spec.interface);

  const gateway = spec.gateway;

  if (!gateway) return null;

  const holder = state.interfaces.find((iface) => iface.addresses.some((address) => address.address === gateway));

  if (holder) return ownerOf(holder.name);

  const via = state.routes
    .filter((route) => route.family === spec.family && route.destination !== 'default')
    .map((route) => ({ device: route.device, cidr: routeDestination(route) }))
    .filter((route) => cidrContainsAddress(route.cidr, gateway))
    .sort((a, b) => Number(b.cidr.split('/')[1]) - Number(a.cidr.split('/')[1]))[0];

  return ownerOf(via?.device);
}

/** Host route that a managed route entry produced (`ip` drops a /32 or /128 suffix of host routes). */
export function routeMatches(spec: NetworkRouteSpec, route: DetectedRoute): boolean {
  return (
    routeDestination(route) === spec.destination &&
    (spec.gateway === null || spec.gateway === route.gateway) &&
    (spec.interface === null || spec.interface === route.device) &&
    (spec.metric === null || spec.metric === route.metric)
  );
}
