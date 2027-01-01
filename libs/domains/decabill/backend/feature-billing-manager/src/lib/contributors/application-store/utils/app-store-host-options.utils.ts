import { INGRESS_NETWORK_NAME } from '@forepath/decabill/shared/util-app-store';

import { SWARM_DEFAULT_NETWORK } from '../../container-manager/constants/container-swarm.constants';
import type { ContainerManagerNetworkDto } from '../../container-manager/dto/container-manager.dto';
import type { BindableAddress } from '../../network-manager/utils/network-manager-detect.utils';

/** Kind of a server address offered for ports published on one address. */
export type AppStoreAddressKind = 'interconnect' | 'private' | 'public';

export interface AppStoreAddressOption {
  address: string;
  family: 'ipv4' | 'ipv6';
  interface: string;
  kind: AppStoreAddressKind;
}

export interface AppStoreNetworkOption {
  name: string;
  driver: string;
  scope: string;
  internal: boolean;
  /** Compose project the network belongs to (a Container Manager project of the customer), if any. */
  project: string | null;
}

/** WireGuard interfaces Interconnect creates (`dic-<8 hex>`). */
const INTERCONNECT_INTERFACE = /^dic-[0-9a-f]{8}$/;
/** Docker networks that cannot be joined as external networks. */
const UNJOINABLE_DRIVERS = new Set(['host', 'null', 'none']);

export function toAddressOptions(addresses: readonly BindableAddress[]): AppStoreAddressOption[] {
  return addresses.map((entry) => ({
    address: entry.address,
    family: entry.family,
    interface: entry.interface,
    kind: INTERCONNECT_INTERFACE.test(entry.interface) ? 'interconnect' : entry.private ? 'private' : 'public',
  }));
}

/**
 * Whether a port may be published on an address of this kind: public addresses only when the template also offers
 * the port publicly (otherwise "one address" would publish a port the template keeps off the internet).
 */
export function addressKindAllowed(kind: AppStoreAddressKind, portModes: readonly string[]): boolean {
  return kind !== 'public' || portModes.includes('public');
}

/**
 * Networks an installation may join: existing, user-managed Docker networks. Docker's own networks and networks an
 * add-on manages (owner label; e.g. other installations or the shared ingress, which have their own bindings) are
 * excluded, and so are networks of a swarm that single containers cannot join.
 */
export function toNetworkOptions(networks: readonly ContainerManagerNetworkDto[]): AppStoreNetworkOption[] {
  return networks
    .filter(
      (network) =>
        (!network.builtin || network.name === SWARM_DEFAULT_NETWORK) &&
        network.attachable &&
        !network.owner &&
        network.name !== INGRESS_NETWORK_NAME &&
        !UNJOINABLE_DRIVERS.has(network.driver),
    )
    .map((network) => ({
      name: network.name,
      driver: network.driver,
      scope: network.scope,
      internal: network.internal,
      project: network.composeProject,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
