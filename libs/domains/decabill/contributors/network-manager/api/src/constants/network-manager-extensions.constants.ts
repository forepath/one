import { extensionPoint } from '@forepath/shared/shared/util-contributor-contract';

import type { HostTunnelSource, NetworkInterfaceOwner } from '../types/network-extensions.types';

export const NETWORK_INTERFACE_OWNERS = extensionPoint<NetworkInterfaceOwner>('network-manager', 'interface-owner');

export const HOST_TUNNELS = extensionPoint<HostTunnelSource>('network-manager', 'host-tunnels');
