import type { InterconnectNetworkInfo, InterconnectNetworkUsePort } from '@decabill/interconnect-api';

import type { InterconnectNetworkEntity } from '../entities/interconnect-network.entity';
import type { UseState } from '../types/interconnect-uses.types';

export function toInfo(network: InterconnectNetworkEntity): InterconnectNetworkInfo {
  return { id: network.id, userId: network.userId, name: network.name, ipv4Cidr: network.ipv4Cidr };
}

export function samePolicy(a: UseState, b: UseState): boolean {
  return (
    a.networkId === b.networkId &&
    JSON.stringify([...a.memberIds].sort()) === JSON.stringify([...b.memberIds].sort()) &&
    JSON.stringify(a.ports.map(portKey)) === JSON.stringify(b.ports.map(portKey))
  );
}

export function sameUse(a: UseState, b: UseState): boolean {
  return a.label === b.label && samePolicy(a, b);
}

export function portKey(port: InterconnectNetworkUsePort): string {
  return `${port.protocol}:${port.portFrom}-${port.portTo}`;
}
