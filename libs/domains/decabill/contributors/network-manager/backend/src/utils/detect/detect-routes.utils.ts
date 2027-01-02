import type { DetectedPolicyRule, DetectedRoute } from '@decabill/network-manager-api';

import { asNumber, asString, parseJsonArray } from './detect-json.utils';

/** `ip -j -4|-6 route show table main`. */
export function parseIpRouteJson(raw: string | undefined, family: 'ipv4' | 'ipv6'): DetectedRoute[] {
  return parseJsonArray(raw)
    .map((row): DetectedRoute | null => {
      const dst = asString(row['dst']);

      if (!dst) return null;

      const type = asString(row['type']);

      if (type && type !== 'unicast') return null;

      return {
        destination: dst === 'default' ? 'default' : dst,
        gateway: asString(row['gateway']),
        device: asString(row['dev']),
        metric: asNumber(row['metric']),
        protocol: asString(row['protocol']),
        scope: asString(row['scope']),
        family,
      };
    })
    .filter((entry): entry is DetectedRoute => !!entry);
}

/** `ip -j -4|-6 rule show` (read-only listing). */
export function parseIpRuleJson(raw: string | undefined, family: 'ipv4' | 'ipv6'): DetectedPolicyRule[] {
  return parseJsonArray(raw).map((row) => {
    const parts: string[] = [];
    const src = asString(row['src']);
    const dst = asString(row['dst']);

    parts.push(src ? `from ${src}${row['srclen'] !== undefined ? `/${String(row['srclen'])}` : ''}` : 'from all');

    if (dst) parts.push(`to ${dst}${row['dstlen'] !== undefined ? `/${String(row['dstlen'])}` : ''}`);

    if (row['fwmark'] !== undefined) parts.push(`fwmark ${String(row['fwmark'])}`);

    if (row['iif'] !== undefined) parts.push(`iif ${String(row['iif'])}`);

    if (row['oif'] !== undefined) parts.push(`oif ${String(row['oif'])}`);

    return {
      priority: asNumber(row['priority']),
      selector: parts.join(' '),
      table: asString(row['table']) ?? String(row['table'] ?? ''),
      family,
    };
  });
}

/** Interface of the IPv4 default route (else IPv6), the one that must never go down. */
export function resolvePrimaryInterface(routes: readonly DetectedRoute[]): string | null {
  const v4 = routes.find((route) => route.destination === 'default' && route.family === 'ipv4' && route.device);
  const v6 = routes.find((route) => route.destination === 'default' && route.family === 'ipv6' && route.device);

  return v4?.device ?? v6?.device ?? null;
}
