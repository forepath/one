import { isIP } from 'node:net';

export function tryResolvePublicIp(item: { serverInfoSnapshot?: Record<string, unknown> | null }): string | null {
  const snapshot = item.serverInfoSnapshot;
  const ip = snapshot && typeof snapshot['publicIp'] === 'string' ? snapshot['publicIp'].trim() : '';

  // Only literal IPv4/IPv6 hosts: blocks hostnames / shell metacharacters if a snapshot is poisoned.
  return ip && isIP(ip) !== 0 ? ip : null;
}
