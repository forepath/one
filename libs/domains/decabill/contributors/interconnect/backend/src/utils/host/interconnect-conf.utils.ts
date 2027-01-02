import { isValidationError } from '@decabill/network-manager-api';

import {
  INTERCONNECT_MAX_METRIC,
  INTERCONNECT_MAX_MTU,
  INTERCONNECT_MIN_MTU,
} from '../../constants/interconnect-ranges.constants';
import type { HostDesiredState, HostLinkState } from '../../types/interconnect-host-state.types';
import { cidrRange } from '../validation/interconnect-cidr.utils';
import { validateWireguardKey } from '../validation/interconnect-peers.utils';

import {
  assertAddress,
  assertCidr,
  assertEndpoint,
  assertInteger,
  assertInterfaceName,
} from './interconnect-assertions.utils';
import { interconnectPskFile } from './interconnect-secret-files.utils';

export function linkLines(link: HostLinkState): string[] {
  assertInterfaceName(link.interfaceName);

  const iface = link.interfaceName;
  const mtu = assertInteger(link.mtu, INTERCONNECT_MIN_MTU, INTERCONNECT_MAX_MTU, 'MTU');

  switch (link.transport) {
    case 'wireguard': {
      if (!link.wireguard) throw new Error(`Link ${iface}: WireGuard peer missing`);

      const key = validateWireguardKey(link.wireguard.publicKey);

      if (isValidationError(key)) throw new Error(`Link ${iface}: invalid public key`);

      const allowed = link.wireguard.allowedIps.map((cidr) => assertCidr(cidr, 'allowed IP'));
      const port = link.listenPort === null ? '-' : String(assertInteger(link.listenPort, 1, 65535, 'listen port'));
      const keepalive = assertInteger(link.wireguard.keepalive, 0, 3600, 'keepalive');

      return [
        `wg ${iface} ${port} ${mtu}`,
        ...(link.pskEnabled ? [`psk ${iface} ${interconnectPskFile(iface)}`] : []),
        `peer ${iface} ${key.value} ${assertEndpoint(link.wireguard.endpoint)} ${allowed.length > 0 ? allowed.join(',') : '-'} ${keepalive}`,
      ];
    }

    case 'gre':

    case 'gretap': {
      const local = assertAddress(link.local, 'local endpoint');
      const remote = assertAddress(link.remote, 'remote endpoint');

      if (local.includes(':') !== remote.includes(':')) throw new Error(`Link ${iface}: mixed address families`);

      const key = link.greKey === null ? '-' : String(assertInteger(link.greKey, 1, 4_294_967_295, 'GRE key'));

      return [`${link.transport} ${iface} ${local} ${remote} ${key} ${mtu}`];
    }

    case 'vxlan': {
      const local = assertAddress(link.local, 'local endpoint');
      const remote = assertAddress(link.remote, 'remote endpoint');

      if (local.includes(':') !== remote.includes(':')) throw new Error(`Link ${iface}: mixed address families`);

      const vni = assertInteger(link.vni, 1, 16_777_215, 'VNI');
      const port = assertInteger(link.listenPort, 1, 65535, 'VXLAN port');

      return [`vxlan ${iface} ${vni} ${local} ${remote} ${port} ${mtu}`];
    }
  }
}

/**
 * interconnect.conf: one validated entry per line, read by the apply program:
 * `wg <if> <listenport|-> <mtu>`, `psk <if> <file>`, `peer <if> <pubkey> <endpoint|-> <allowedips,comma|-> <keepalive>`,
 * `gre|gretap <if> <local> <remote> <key|-> <mtu>`, `vxlan <if> <vni> <local> <remote> <port> <mtu>`,
 * `addr <if> <cidr>`, `route <dst> <if> <metric>`, `docker-forward` (Docker hosts: mesh traffic passes DOCKER-USER).
 */
export function renderInterconnectConf(
  state: Pick<HostDesiredState, 'links' | 'addresses' | 'routes'> & { dockerForward?: boolean },
): string {
  const lines = ['# Managed by Decabill (Interconnect). Changes made here are overwritten.'];
  const interfaces = new Set<string>();

  for (const link of [...state.links].sort((a, b) => (a.interfaceName < b.interfaceName ? -1 : 1))) {
    if (interfaces.has(link.interfaceName)) throw new Error(`Duplicate interface ${link.interfaceName}`);

    interfaces.add(link.interfaceName);
    lines.push(...linkLines(link));
  }

  for (const address of state.addresses) {
    assertInterfaceName(address.interface);

    if (!interfaces.has(address.interface)) continue;

    lines.push(`addr ${address.interface} ${assertCidr(address.cidr, 'address', true)}`);
  }

  for (const route of state.routes) {
    assertInterfaceName(route.interface);

    if (!interfaces.has(route.interface)) continue;

    const destination = assertCidr(route.destination, 'route');

    if (cidrRange(destination)?.prefixLength === 0) throw new Error('The default route cannot be routed into the mesh');

    lines.push(
      `route ${destination} ${route.interface} ${assertInteger(route.metric, 1, INTERCONNECT_MAX_METRIC * 2, 'metric')}`,
    );
  }

  // Docker's FORWARD policy drops routed traffic: hubs / gateways on Docker hosts accept mesh traffic in DOCKER-USER.
  if (state.dockerForward && interfaces.size > 0) lines.push('docker-forward');

  return `${lines.join('\n')}\n`;
}
