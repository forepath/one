import type {
  DetectedFirewallBackend,
  FirewalldZoneInfo,
  NetworkFirewallBackend,
  UfwAddedRule,
  UfwStatusRule,
} from '@decabill/network-manager-api';

export function parseFirewallBackends(raw: string | undefined): DetectedFirewallBackend[] {
  const result: DetectedFirewallBackend[] = [];

  for (const line of (raw ?? '').split('\n')) {
    const [name, installed, state] = line.trim().split(/\s+/);

    if (installed !== 'installed') continue;

    if (name === 'ufw' || name === 'firewalld' || name === 'nftables') {
      result.push({ name, installed: true, active: state === 'active', detail: null });
    } else if (name === 'iptables') {
      result.push({ name, installed: true, active: false, detail: state === 'nf_tables' ? 'nf_tables' : 'legacy' });
    }
  }

  return result;
}

/** The backend Decabill manages: an active ufw, else a running firewalld, else the Decabill nftables table. */
export function resolveActiveFirewallBackend(
  backends: readonly DetectedFirewallBackend[],
): NetworkFirewallBackend | null {
  for (const name of ['ufw', 'firewalld', 'nftables'] as const) {
    if (backends.some((backend) => backend.name === name && backend.active)) return name;
  }

  return null;
}

/** Firewall Decabill enables when none is active: ufw on Ubuntu, firewalld on Enterprise Linux, nftables elsewhere. */
export function resolveDefaultFirewallBackend(
  osLine: string | undefined,
  backends: readonly DetectedFirewallBackend[],
): NetworkFirewallBackend {
  const [id = '', , ...like] = (osLine ?? '').trim().split(/\s+/);
  const family = [id, ...like].join(' ').toLowerCase();
  const has = (name: NetworkFirewallBackend): boolean => backends.some((backend): boolean => backend.name === name);

  if (id === 'ubuntu' && has('ufw')) return 'ufw';

  if (/rhel|centos|fedora|rocky|almalinux/.test(family) && has('firewalld')) return 'firewalld';

  return 'nftables';
}

/** `ufw status numbered`. */
export function parseUfwNumbered(raw: string | undefined): UfwStatusRule[] {
  const result: UfwStatusRule[] = [];

  for (const line of (raw ?? '').split('\n')) {
    const match = /^\[\s*(\d+)\]\s+(.+?)\s+(ALLOW|DENY|REJECT|LIMIT)(?:\s+(IN|OUT|FWD))?\s+(.+?)(?:\s+#\s*(.*))?$/.exec(
      line.trimEnd(),
    );

    if (!match) continue;

    result.push({
      number: Number.parseInt(match[1], 10),
      to: match[2].trim(),
      action: match[3],
      direction: match[4] ?? 'IN',
      from: match[5].trim(),
      comment: match[6]?.trim() || null,
      v6: /\(v6\)/.test(match[2]) || /\(v6\)/.test(match[5]),
    });
  }

  return result;
}

/**
 * `ufw show added` (rules of an inactive ufw): `ufw allow 443/tcp comment '…'`,
 * `ufw deny from 192.0.2.0/24 to any port 5432 proto tcp`, `ufw allow 60000:61000/udp`,
 * `ufw allow in on eth1 from 10.0.0.0/16`, `ufw route allow in on dic-+ out on dic-+`.
 */
export function parseUfwAdded(raw: string | undefined): UfwAddedRule[] {
  const result: UfwAddedRule[] = [];

  for (const rawLine of (raw ?? '').split('\n')) {
    const line = rawLine.trim();
    const match = /^ufw (route )?(allow|deny|reject|limit)\b(.*)$/.exec(line);

    if (!match) continue;

    const rest = match[3];
    const comment = /comment '(.*)'$/.exec(rest)?.[1] ?? null;
    const body = rest.replace(/\s*comment '.*'$/, '');
    const short = /(?:^|\s)(\d{1,5}(?::\d{1,5})?)\/(tcp|udp)(?:\s|$)/.exec(body);
    const portMatch = /\bport (\d{1,5}(?::\d{1,5})?)\b/.exec(body);
    const proto = /\bproto (tcp|udp|gre|esp)\b/.exec(body)?.[1];
    const from = /\bfrom (\S+)/.exec(body)?.[1];
    const to = /\bto (\S+)/.exec(body)?.[1];

    result.push({
      line,
      action: match[2],
      port: (short?.[1] ?? portMatch?.[1] ?? null)?.replace(':', '-') ?? null,
      protocol: (short?.[2] ?? proto ?? 'any') as UfwAddedRule['protocol'],
      source: from && from !== 'any' ? from : null,
      comment,
      route: !!match[1],
      inInterface: ufwInterfaceName(/\bin on (\S+)/.exec(body)?.[1]),
      outInterface: ufwInterfaceName(/\bout on (\S+)/.exec(body)?.[1]),
      destination: to && to !== 'any' ? to : null,
    });
  }

  return result;
}

/** ufw / iptables interface (`dic-+`) in the rule model notation (`dic-*`). */
export function ufwInterfaceName(raw: string | undefined | null): string | null {
  if (!raw) return null;

  return raw.endsWith('+') ? `${raw.slice(0, -1)}*` : raw;
}

/** `Default: deny (incoming), allow (outgoing), disabled (routed)` of `ufw status verbose`. */
export function parseUfwDefaultIncoming(raw: string | undefined): string | null {
  const match = /Default:\s*([a-z]+)\s*\(incoming\)/i.exec(raw ?? '');

  return match ? match[1].toLowerCase() : null;
}

/** `firewall-cmd --list-all`. */
export function parseFirewalldListAll(raw: string | undefined): FirewalldZoneInfo | null {
  const text = raw ?? '';

  if (!text.trim()) return null;

  const lines = text.split('\n');
  const zone = /^(\S+)/.exec(lines[0] ?? '')?.[1] ?? null;
  const field = (name: string): string => {
    const line = lines.find((candidate) => candidate.trim().startsWith(`${name}:`));

    return line
      ? line
          .trim()
          .slice(name.length + 1)
          .trim()
      : '';
  };
  const richRules: string[] = [];
  const richIndex = lines.findIndex((line) => line.trim().startsWith('rich rules:'));

  if (richIndex >= 0) {
    const inline = lines[richIndex].trim().slice('rich rules:'.length).trim();

    if (inline) richRules.push(inline);

    for (const line of lines.slice(richIndex + 1)) {
      if (!/^\s+rule /.test(line)) break;

      richRules.push(line.trim());
    }
  }

  return {
    zone,
    target: field('target') || null,
    interfaces: field('interfaces').split(/\s+/).filter(Boolean),
    services: field('services').split(/\s+/).filter(Boolean),
    ports: field('ports').split(/\s+/).filter(Boolean),
    richRules,
    masquerade: field('masquerade') === 'yes',
  };
}
