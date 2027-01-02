import type { ContainerManagerPort } from '../types/container-manager.types';

/**
 * Ports of a container as text: `8080 → 80/tcp`, consecutive ports as one range (`10000-10099 → 10000-10099/udp`).
 * IPv4 and IPv6 publications of the same port count once.
 */
export function containerPortsText(ports: readonly ContainerManagerPort[]): string | null {
  const groups: Array<{ ip: string; type: string; host: number | null; target: number; count: number }> = [];
  const sorted = ports
    .map((port) => ({
      ip: port.ip && port.ip !== '0.0.0.0' && port.ip !== '::' ? port.ip : '',
      type: port.type,
      host: port.publicPort ?? null,
      target: port.privatePort,
    }))
    .sort(
      (a, b) =>
        a.type.localeCompare(b.type) ||
        a.ip.localeCompare(b.ip) ||
        a.target - b.target ||
        (a.host ?? 0) - (b.host ?? 0),
    );

  for (const port of sorted) {
    const last = groups.at(-1);
    const same =
      last && last.type === port.type && last.ip === port.ip && (last.host === null) === (port.host === null);

    if (same && port.target === last.target + last.count - 1 && port.host === hostEnd(last)) continue;

    if (same && port.target === last.target + last.count && (port.host === null || port.host === hostEnd(last)! + 1)) {
      last.count += 1;
    } else {
      groups.push({ ...port, count: 1 });
    }
  }

  return (
    groups
      .sort((a, b) => a.target - b.target)
      .map(({ ip, type, host, target, count }) =>
        host === null
          ? `${range(target, count)}/${type}`
          : `${ip ? `${ip}:` : ''}${range(host, count)} → ${range(target, count)}/${type}`,
      )
      .join(', ') || null
  );
}

function hostEnd(group: { host: number | null; count: number }): number | null {
  return group.host === null ? null : group.host + group.count - 1;
}

function range(first: number, count: number): string {
  return count > 1 ? `${first}-${first + count - 1}` : String(first);
}
