import { isIP } from 'node:net';

/**
 * Tunnels between the customer's own servers that end on a server (links of Interconnect). IDS / IPS never blocks them.
 * Modules register a source at module init, without importing each other. Process-wide, one source per module.
 */

export type HostTunnel =
  /** Checks every packet itself (WireGuard): open for any address, the other side may change its own. */
  | { protocol: 'udp'; port: number; peer: null }
  /** Does not check who sends (VXLAN, GRE): only open for the address of the other side. */
  | { protocol: 'udp'; port: number; peer: string }
  | { protocol: 'gre'; peer: string };

/** Tunnels of one module on a server (subscription item), read from the module's own records. */
export type HostTunnelSource = (itemId: string) => Promise<HostTunnel[]>;

const MODULE_KEY_PATTERN = /^[a-z][a-z0-9-]{0,63}$/;
const sources = new Map<string, HostTunnelSource>();

export function registerHostTunnels(module: string, source: HostTunnelSource): void {
  if (!MODULE_KEY_PATTERN.test(module)) {
    throw new Error(`Invalid tunnel module: ${module}`);
  }

  sources.set(module, source);
}

export async function hostTunnels(itemId: string): Promise<HostTunnel[]> {
  return (await Promise.all([...sources.values()].map(async (source) => await source(itemId)))).flat();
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

/** Tests only. */
export function clearHostTunnels(): void {
  sources.clear();
}
