import { INTERCONNECT_FRR_MANAGED_MARKER } from '../../constants/host/interconnect-host.constants';
import { BGP_NEIGHBOR_SECRET_SLOT } from '../../constants/host/interconnect-scripts.constants';
import { INTERCONNECT_MAX_METRIC } from '../../constants/interconnect-ranges.constants';
import type { HostFrrState } from '../../types/interconnect-host-state.types';
import { cidrContains } from '../validation/interconnect-cidr.utils';

import { assertAddress, assertCidr, assertInteger, assertInterfaceName } from './interconnect-assertions.utils';
import { bgpSecretId } from './interconnect-secret-files.utils';

/**
 * frr.conf (dynamic mode): OSPF on the mesh links (point-to-point, optional BFD), the host's announced subnets
 * redistributed with their metric, BGP to the external neighbors of gateways with prefix lists that always reject the
 * default routes and the underlay, redundant gateways through equal announcements. BGP passwords are placeholders the
 * apply program fills from the host's secret files (never in this file). First line: {@link INTERCONNECT_FRR_MANAGED_MARKER}.
 */
export function renderFrrConfig(frr: HostFrrState, options: { hostname?: string } = {}): string {
  const routerId = assertAddress(frr.routerId, 'router id');

  if (routerId.includes(':')) throw new Error('The router id must be an IPv4 address');

  const area = /^\d{1,3}(?:\.\d{1,3}){3}$/.test(frr.ospfArea) ? frr.ospfArea : null;

  if (!area) throw new Error('Invalid OSPF area');

  const reject = frr.rejectPrefixes.map((cidr) => assertCidr(cidr, 'prefix'));
  const announced = frr.announced.map((subnet) => ({
    cidr: assertCidr(subnet.cidr, 'announced subnet'),
    metric: assertInteger(subnet.metric, 0, INTERCONNECT_MAX_METRIC, 'metric'),
  }));
  const overlays = frr.overlays.map((cidr) => assertCidr(cidr, 'overlay'));
  const lines: string[] = [INTERCONNECT_FRR_MANAGED_MARKER, 'frr defaults traditional'];

  if (options.hostname && /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(options.hostname)) {
    lines.push(`hostname ${options.hostname}`);
  }

  lines.push('log syslog informational', 'service integrated-vtysh-config', '!');

  // Prefix lists (IPv4 / IPv6): never the default routes or the underlay.
  for (const family of ['ip', 'ipv6'] as const) {
    const list = `DECABILL-IC-REJECT${family === 'ipv6' ? '-V6' : ''}`;
    const v6 = family === 'ipv6';
    const entries = reject.filter((cidr) => cidr.includes(':') === v6);
    let seq = 5;

    for (const cidr of entries) {
      lines.push(
        `${family} prefix-list ${list} seq ${seq} deny ${cidr}${cidr.endsWith('/0') ? '' : ` le ${v6 ? 128 : 32}`}`,
      );
      seq += 5;
    }

    lines.push(`${family} prefix-list ${list} seq ${seq} permit ${v6 ? '::/0' : '0.0.0.0/0'} le ${v6 ? 128 : 32}`);
  }

  announced.forEach((subnet, index) => {
    const family = subnet.cidr.includes(':') ? 'ipv6' : 'ip';

    lines.push(`${family} prefix-list DECABILL-IC-ANNOUNCE-${index + 1} seq 5 permit ${subnet.cidr}`);
  });

  // Towards BGP neighbors: only the overlays and the announced subnets, never a rejected prefix.
  for (const family of ['ip', 'ipv6'] as const) {
    const v6 = family === 'ipv6';
    const list = `DECABILL-IC-OUT${v6 ? '-V6' : ''}`;
    let seq = 5;

    for (const cidr of reject.filter((entry) => entry.includes(':') === v6)) {
      lines.push(
        `${family} prefix-list ${list} seq ${seq} deny ${cidr}${cidr.endsWith('/0') ? '' : ` le ${v6 ? 128 : 32}`}`,
      );
      seq += 5;
    }

    for (const cidr of overlays.filter((entry) => entry.includes(':') === v6)) {
      lines.push(`${family} prefix-list ${list} seq ${seq} permit ${cidr}`);
      seq += 5;
    }

    // Addresses of external devices are part of the overlay (sent as one range above).
    for (const subnet of announced.filter(
      (entry) => entry.cidr.includes(':') === v6 && !overlays.some((overlay) => cidrContains(overlay, entry.cidr)),
    )) {
      lines.push(`${family} prefix-list ${list} seq ${seq} permit ${subnet.cidr}`);
      seq += 5;
    }

    lines.push(`${family} prefix-list ${list} seq ${seq} deny ${v6 ? '::/0' : '0.0.0.0/0'} le ${v6 ? 128 : 32}`);
  }

  lines.push('!');
  // Redistribution into OSPF: only the announced subnets, each with its metric.
  announced.forEach((subnet, index) => {
    const family = subnet.cidr.includes(':') ? 'ipv6' : 'ip';

    lines.push(
      `route-map DECABILL-IC-ANNOUNCE permit ${(index + 1) * 10}`,
      ` match ${family} address prefix-list DECABILL-IC-ANNOUNCE-${index + 1}`,
      ` set metric ${subnet.metric}`,
      '!',
    );
  });
  lines.push(
    'route-map DECABILL-IC-ANNOUNCE deny 65535',
    '!',
    // Routes learned through OSPF / BGP are installed only when the REJECT list permits them.
    'route-map DECABILL-IC-IMPORT permit 10',
    ' match ip address prefix-list DECABILL-IC-REJECT',
    '!',
    'route-map DECABILL-IC-IMPORT-V6 permit 10',
    ' match ipv6 address prefix-list DECABILL-IC-REJECT-V6',
    '!',
    'ip protocol ospf route-map DECABILL-IC-IMPORT',
    'ip protocol bgp route-map DECABILL-IC-IMPORT',
    'ipv6 protocol bgp route-map DECABILL-IC-IMPORT-V6',
    '!',
  );

  for (const ospf of frr.ospfInterfaces) {
    assertInterfaceName(ospf.interface);
    lines.push(
      `interface ${ospf.interface}`,
      ` ip ospf area ${area}`,
      ' ip ospf network point-to-point',
      ` ip ospf cost ${assertInteger(ospf.cost, 1, 65535, 'OSPF cost')}`,
      ...(frr.bfd ? [' ip ospf bfd'] : []),
      'exit',
      '!',
    );
  }

  lines.push(
    'router ospf',
    ` ospf router-id ${routerId}`,
    ' passive-interface default',
    ...frr.ospfInterfaces.map((ospf) => ` no passive-interface ${ospf.interface}`),
    ...(announced.length > 0
      ? [
          ' redistribute kernel route-map DECABILL-IC-ANNOUNCE',
          ' redistribute connected route-map DECABILL-IC-ANNOUNCE',
        ]
      : []),
    ...(frr.bgpNeighbors.length > 0 ? [' redistribute bgp route-map DECABILL-IC-IMPORT'] : []),
    'exit',
    '!',
  );

  if (frr.bgpNeighbors.length > 0) {
    const asn = assertInteger(frr.asn, 1, 4_294_967_294, 'ASN');

    lines.push(`router bgp ${asn}`, ` bgp router-id ${routerId}`, ' no bgp default ipv4-unicast');

    for (const neighbor of frr.bgpNeighbors) {
      const address = assertAddress(neighbor.address, 'BGP neighbor');
      const peerAsn = assertInteger(neighbor.asn, 1, 4_294_967_294, 'peer ASN');

      lines.push(` neighbor ${address} remote-as ${peerAsn}`);

      if (/^[A-Za-z0-9 _.,:()/+-]{1,64}$/.test(neighbor.description)) {
        lines.push(` neighbor ${address} description ${neighbor.description}`);
      }

      if (neighbor.passwordSet) {
        lines.push(` neighbor ${address} password ${BGP_NEIGHBOR_SECRET_SLOT}${bgpSecretId(neighbor.id)}@@`);
      }

      if (neighbor.bfd) lines.push(` neighbor ${address} bfd`);
    }

    for (const family of ['ipv4', 'ipv6'] as const) {
      const neighbors = frr.bgpNeighbors.filter((neighbor) => neighbor.address.includes(':') === (family === 'ipv6'));

      if (neighbors.length === 0) continue;

      const suffix = family === 'ipv6' ? '-V6' : '';

      lines.push(` address-family ${family} unicast`);

      overlays
        .filter((cidr) => cidr.includes(':') === (family === 'ipv6'))
        .forEach((cidr) => lines.push(`  aggregate-address ${cidr} summary-only`));
      lines.push(`  redistribute ospf route-map DECABILL-IC-IMPORT${suffix}`);
      lines.push(`  redistribute connected route-map DECABILL-IC-IMPORT${suffix}`);
      lines.push(`  redistribute kernel route-map DECABILL-IC-IMPORT${suffix}`);

      for (const neighbor of neighbors) {
        const address = assertAddress(neighbor.address, 'BGP neighbor');

        lines.push(
          `  neighbor ${address} activate`,
          `  neighbor ${address} prefix-list DECABILL-IC-REJECT${suffix} in`,
          `  neighbor ${address} prefix-list DECABILL-IC-OUT${suffix} out`,
        );
      }

      lines.push(' exit-address-family');
    }

    lines.push('exit', '!');
  }

  lines.push('end');

  return `${lines.join('\n')}\n`;
}
