import { isIP } from 'node:net';

import type { HostTunnel } from '@decabill/network-manager-api';

import { SET_KEYS } from '../../constants/ips-table.constants';
import { NETWORK_IPS_NFT_TABLE } from '../../constants/network-ips.constants';

/** nftables set of one protection and address family (`sshd4`, `nginx_auth6`). */
export function ipsSetName(key: string, family: 4 | 6): string {
  return `${key.replace(/-/g, '_')}${family}`;
}

/**
 * The table: one address set per protection (an address blocked by two of them stays blocked until both let go) and one
 * chain at prerouting after connection tracking (-150, before destination NAT, so published container ports are covered).
 * Only packets in the original direction are dropped: answers to connections the server opened itself (node agent,
 * updates) always pass, and so do the tunnels to the customer's other servers: a failed login from one of them must not
 * cut their network. Loading it again keeps the blocked addresses.
 */
export function buildIpsTable(ignoreRanges: readonly string[], tunnels: readonly HostTunnel[] = []): string {
  const table = `inet ${NETWORK_IPS_NFT_TABLE}`;
  const ignore = {
    4: ignoreRanges.filter((range) => !range.includes(':')),
    6: ignoreRanges.filter((range) => range.includes(':')),
  };
  const families = [4, 6] as const;
  const type = (family: 4 | 6): 'ipv4_addr' | 'ipv6_addr' => (family === 4 ? 'ipv4_addr' : 'ipv6_addr');
  const saddr = (family: 4 | 6): 'ip saddr' | 'ip6 saddr' => (family === 4 ? 'ip saddr' : 'ip6 saddr');

  return [
    '# Managed by Decabill (IDS / IPS). Changes are overwritten.',
    `add table ${table}`,
    ...families.flatMap((family) => [
      `add set ${table} ignore${family} { type ${type(family)}; flags interval; auto-merge; }`,
      `flush set ${table} ignore${family}`,
      ...(ignore[family].length > 0 ? [`add element ${table} ignore${family} { ${ignore[family].join(', ')} }`] : []),
    ]),
    ...SET_KEYS.flatMap((key) =>
      families.map((family) => `add set ${table} ${ipsSetName(key, family)} { type ${type(family)}; }`),
    ),
    `add chain ${table} prerouting { type filter hook prerouting priority -150; policy accept; }`,
    `flush chain ${table} prerouting`,
    `add rule ${table} prerouting iifname "lo" accept`,
    `add rule ${table} prerouting ct direction reply accept`,
    ...families.map((family) => `add rule ${table} prerouting ${saddr(family)} @ignore${family} accept`),
    ...tunnelMatches(tunnels).map((match) => `add rule ${table} prerouting ${match} accept`),
    ...SET_KEYS.flatMap((key) =>
      families.map(
        (family) =>
          `add rule ${table} prerouting ct direction original ${saddr(family)} @${ipsSetName(key, family)} counter drop`,
      ),
    ),
    '',
  ].join('\n');
}

/** nftables matches of the tunnels, sorted and without duplicates; tunnels with an invalid port or address are left out. */
export function tunnelMatches(tunnels: readonly HostTunnel[]): string[] {
  const matches = tunnels.flatMap((tunnel) => {
    const family = tunnel.peer === null || tunnel.peer.includes('%') ? 0 : isIP(tunnel.peer);

    if (tunnel.peer !== null && family === 0) return [];

    const from = family === 0 ? '' : `${family === 4 ? 'ip' : 'ip6'} saddr ${tunnel.peer} `;

    if (tunnel.protocol === 'gre') return [`${from}meta l4proto gre`];

    return Number.isInteger(tunnel.port) && tunnel.port >= 1 && tunnel.port <= 65_535
      ? [`${from}udp dport ${tunnel.port}`]
      : [];
  });

  return [...new Set(matches)].sort();
}
