import type { DetectedListeningPort } from '@decabill/network-manager-api';

import { NETWORK_DETECT_SECTIONS } from '../../constants/network-detect.constants';
import type { NetworkDetectSection } from '../../types/network-detect.types';

export function splitDetectSections(stdout: string): Partial<Record<NetworkDetectSection, string>> {
  const sections: Partial<Record<NetworkDetectSection, string>> = {};
  let current: NetworkDetectSection | null = null;
  let buffer: string[] = [];
  const flush = (): void => {
    if (current) sections[current] = buffer.join('\n');
  };

  for (const line of stdout.split('\n')) {
    const match = /^@@([a-z0-9]+)$/.exec(line.trim());

    if (match) {
      flush();
      current = (NETWORK_DETECT_SECTIONS as readonly string[]).includes(match[1])
        ? (match[1] as NetworkDetectSection)
        : null;
      buffer = [];
      continue;
    }

    if (current) buffer.push(line);
  }

  flush();

  return sections;
}

/** `ss -H -tulnp`: `tcp LISTEN 0 4096 0.0.0.0:22 0.0.0.0:* users:(("sshd",pid=1,fd=3))`. */
export function parseSsListening(raw: string | undefined): DetectedListeningPort[] {
  const result: DetectedListeningPort[] = [];
  const seen = new Set<string>();

  for (const line of (raw ?? '').split('\n')) {
    const columns = line.trim().split(/\s+/);

    if (columns.length < 5) continue;

    const netid = columns[0];

    if (netid !== 'tcp' && netid !== 'udp') continue;

    if (netid === 'tcp' && columns[1] !== 'LISTEN') continue;

    const local = columns[4];
    const separator = local.lastIndexOf(':');

    if (separator <= 0) continue;

    const port = Number.parseInt(local.slice(separator + 1), 10);

    if (!Number.isInteger(port) || port < 1 || port > 65535) continue;

    const address = local
      .slice(0, separator)
      .replace(/^\[|\]$/g, '')
      .replace(/%.*$/, '');
    const isLoopback = address === '::1' || address.startsWith('127.') || address === 'localhost';
    const processMatch = /users:\(\("([^"]{1,64})"/.exec(line);
    const key = `${netid}/${port}/${address}`;

    if (seen.has(key)) continue;

    seen.add(key);
    result.push({
      protocol: netid,
      port,
      address,
      process: processMatch ? processMatch[1] : null,
      public: !isLoopback,
    });
  }

  return result.sort((a, b) => a.port - b.port || a.protocol.localeCompare(b.protocol));
}

export function parseSshPorts(raw: string | undefined): number[] {
  const ports = (raw ?? '')
    .split('\n')
    .map((line) => Number.parseInt(line.trim(), 10))
    .filter((port) => Number.isInteger(port) && port > 0 && port < 65536);

  return ports.length > 0 ? [...new Set(ports)] : [22];
}

export function parseNetworkStack(raw: string | undefined): string[] {
  const allowed = new Set(['netplan', 'systemd-networkd', 'NetworkManager', 'ifupdown', 'cloud-init']);

  return [
    ...new Set(
      (raw ?? '')
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => allowed.has(line)),
    ),
  ];
}

export function parseForwarding(raw: string | undefined): { ipv4: boolean; ipv6: boolean } {
  const [v4, v6] = (raw ?? '').trim().split(/\s+/);

  return { ipv4: v4 === '1', ipv6: v6 === '1' };
}

/** Change markers (`<changeId>.pending`, `<changeId>.rolledback`, `<changeId>.confirmed`). */
export function parsePendingMarkers(raw: string | undefined): {
  pending: string[];
  rolledBack: string[];
  confirmed: string[];
} {
  const pending: string[] = [];
  const rolledBack: string[] = [];
  const confirmed: string[] = [];

  for (const line of (raw ?? '').split('\n')) {
    const match = /^([a-f0-9-]{36})\.(pending|rolledback|confirmed)$/.exec(line.trim());

    if (!match) continue;

    (match[2] === 'pending' ? pending : match[2] === 'rolledback' ? rolledBack : confirmed).push(match[1]);
  }

  return { pending, rolledBack, confirmed };
}
