import { isIP } from 'node:net';

import {
  NETWORK_MANAGER_APPLY_BIN,
  NETWORK_MANAGER_FIREWALL_FILE,
  NETWORK_MANAGER_NFT_TABLE,
  NETWORK_MANAGER_PENDING_DIR,
  NETWORK_MANAGER_RECOVER_BIN,
  type NetworkFirewallBackend,
} from '../constants/network-manager.constants';

/**
 * Read-only detection of the host's firewall and network setup in one command (sections separated by `@@<name>`
 * lines), plus pure parsers of the section contents. Never changes anything on the host.
 */

export const NETWORK_DETECT_SECTIONS = [
  'os',
  'tooling',
  'addr',
  'route4',
  'route6',
  'rule4',
  'rule6',
  'listen',
  'sshd',
  'forward',
  'stack',
  'fw',
  'ufw',
  'ufwn',
  'firewalld',
  'ufwadded',
  'firewalldoff',
  'nftfile',
  'nft',
  'nfttables',
  'docker',
  'pending',
] as const;

export type NetworkDetectSection = (typeof NETWORK_DETECT_SECTIONS)[number];

export const NETWORK_DETECT_SCRIPT = [
  'export LC_ALL=C',
  'echo @@os; ( . /etc/os-release 2> /dev/null; echo "${ID:-unknown} ${VERSION_ID:-} ${ID_LIKE:-}" )',
  // Older installs without the recover step count as missing (the install adds it).
  `echo @@tooling; if [ -x ${NETWORK_MANAGER_APPLY_BIN} ] && [ -x ${NETWORK_MANAGER_RECOVER_BIN} ]; then echo installed; else echo missing; fi`,
  "echo @@addr; ip -j -s addr show 2> /dev/null || echo '[]'",
  "echo @@route4; ip -j -4 route show table main 2> /dev/null || echo '[]'",
  "echo @@route6; ip -j -6 route show table main 2> /dev/null || echo '[]'",
  "echo @@rule4; ip -j -4 rule show 2> /dev/null || echo '[]'",
  "echo @@rule6; ip -j -6 rule show 2> /dev/null || echo '[]'",
  'echo @@listen; ss -H -tulnp 2> /dev/null || ss -H -tuln 2> /dev/null || true',
  'echo @@sshd; (sshd -T 2> /dev/null || /usr/sbin/sshd -T 2> /dev/null) | awk \'$1=="port"{print $2}\'',
  'echo @@forward; echo "$(cat /proc/sys/net/ipv4/ip_forward 2> /dev/null || echo 0) $(cat /proc/sys/net/ipv6/conf/all/forwarding 2> /dev/null || echo 0)"',
  'echo @@stack',
  'ls /etc/netplan/*.yaml > /dev/null 2>&1 && echo netplan',
  'systemctl is-active --quiet systemd-networkd 2> /dev/null && echo systemd-networkd',
  'systemctl is-active --quiet NetworkManager 2> /dev/null && echo NetworkManager',
  '[ -f /etc/network/interfaces ] && echo ifupdown',
  '[ -d /etc/cloud/cloud.cfg.d ] && echo cloud-init',
  'echo @@fw',
  'if command -v ufw > /dev/null 2>&1; then if ufw status 2> /dev/null | head -n 1 | grep -q "Status: active"; then echo "ufw installed active"; else echo "ufw installed inactive"; fi; fi',
  'if command -v firewall-cmd > /dev/null 2>&1; then if firewall-cmd --state 2> /dev/null | grep -q running; then echo "firewalld installed active"; else echo "firewalld installed inactive"; fi; fi',
  `if command -v nft > /dev/null 2>&1; then if nft list table inet ${NETWORK_MANAGER_NFT_TABLE} > /dev/null 2>&1; then echo "nftables installed active"; else echo "nftables installed inactive"; fi; fi`,
  'if command -v iptables > /dev/null 2>&1; then if iptables -V 2> /dev/null | grep -q nf_tables; then echo "iptables installed nf_tables"; else echo "iptables installed legacy"; fi; fi',
  'echo @@ufw; ufw status verbose 2> /dev/null | head -n 12 || true',
  'echo @@ufwn; ufw status numbered 2> /dev/null | head -n 600 || true',
  'echo @@firewalld; if firewall-cmd --state > /dev/null 2>&1; then firewall-cmd --list-all 2> /dev/null | head -n 400; fi',
  // Rules of an inactive firewall (kept by ufw and firewalld, the Decabill nftables file): managed while it is off.
  'echo @@ufwadded; if command -v ufw > /dev/null 2>&1; then ufw show added 2> /dev/null | head -n 600; fi',
  'echo @@firewalldoff; if command -v firewall-offline-cmd > /dev/null 2>&1 && ! firewall-cmd --state > /dev/null 2>&1; then firewall-offline-cmd --list-all 2> /dev/null | head -n 400; fi',
  `echo @@nftfile; cat ${NETWORK_MANAGER_FIREWALL_FILE} 2> /dev/null | head -n 1000 || true`,
  `echo @@nft; nft list table inet ${NETWORK_MANAGER_NFT_TABLE} 2> /dev/null | head -n 1000 || true`,
  'echo @@nfttables; nft list tables 2> /dev/null || true',
  'echo @@docker; if command -v docker > /dev/null 2>&1 || [ -S /var/run/docker.sock ]; then echo yes; else echo no; fi',
  `echo @@pending; ls ${NETWORK_MANAGER_PENDING_DIR} 2> /dev/null | grep -E '^[a-f0-9-]{36}\\.(pending|rolledback|confirmed)$' || true`,
  'echo @@end',
].join('\n');

export function splitDetectSections(stdout: string): Partial<Record<NetworkDetectSection, string>> {
  const sections: Partial<Record<NetworkDetectSection, string>> = {};
  let current: NetworkDetectSection | null = null;
  let buffer: string[] = [];
  const flush = () => {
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

export interface DetectedAddress {
  address: string;
  prefixLength: number;
  family: 'ipv4' | 'ipv6';
  scope: string;
  dynamic: boolean;
}

export interface DetectedInterface {
  name: string;
  state: string;
  mac: string | null;
  mtu: number | null;
  loopback: boolean;
  addresses: DetectedAddress[];
  rxBytes: number | null;
  txBytes: number | null;
  rxPackets: number | null;
  txPackets: number | null;
}

/** `ip -j -s addr show`. */
export function parseIpAddrJson(raw: string | undefined): DetectedInterface[] {
  const rows = parseJsonArray(raw);

  return rows
    .map((row): DetectedInterface | null => {
      const name = asString(row['ifname']);

      if (!name) return null;

      const flags = Array.isArray(row['flags']) ? (row['flags'] as unknown[]).map(String) : [];
      const stats = asRecord(row['stats64']) ?? asRecord(row['stats']);
      const rx = asRecord(stats?.['rx']);
      const tx = asRecord(stats?.['tx']);
      const addrInfo = Array.isArray(row['addr_info']) ? (row['addr_info'] as unknown[]) : [];

      return {
        name,
        state: asString(row['operstate']) ?? 'UNKNOWN',
        mac: asString(row['address']),
        mtu: asNumber(row['mtu']),
        loopback: flags.includes('LOOPBACK') || asString(row['link_type']) === 'loopback',
        addresses: addrInfo
          .map((entry) => asRecord(entry))
          .filter((entry): entry is Record<string, unknown> => !!entry)
          .map((entry): DetectedAddress | null => {
            const local = asString(entry['local']);
            const prefix = asNumber(entry['prefixlen']);
            const familyRaw = asString(entry['family']);

            if (!local || prefix === null || isIP(local) === 0) return null;

            return {
              address: local,
              prefixLength: prefix,
              family: familyRaw === 'inet6' ? 'ipv6' : 'ipv4',
              scope: asString(entry['scope']) ?? 'global',
              dynamic: entry['dynamic'] === true,
            };
          })
          .filter((entry): entry is DetectedAddress => !!entry),
        rxBytes: asNumber(rx?.['bytes']),
        txBytes: asNumber(tx?.['bytes']),
        rxPackets: asNumber(rx?.['packets']),
        txPackets: asNumber(tx?.['packets']),
      };
    })
    .filter((entry): entry is DetectedInterface => !!entry);
}

export interface DetectedRoute {
  destination: string;
  gateway: string | null;
  device: string | null;
  metric: number | null;
  protocol: string | null;
  scope: string | null;
  family: 'ipv4' | 'ipv6';
}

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

export interface DetectedPolicyRule {
  priority: number | null;
  selector: string;
  table: string;
  family: 'ipv4' | 'ipv6';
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

export interface DetectedListeningPort {
  protocol: 'tcp' | 'udp';
  port: number;
  address: string;
  process: string | null;
  /** Reachable from outside (not bound to loopback). */
  public: boolean;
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

export interface DetectedFirewallBackend {
  name: NetworkFirewallBackend | 'iptables';
  installed: boolean;
  active: boolean;
  /** iptables only: `nf_tables` or `legacy`. */
  detail: string | null;
}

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
  const has = (name: NetworkFirewallBackend) => backends.some((backend) => backend.name === name);

  if (id === 'ubuntu' && has('ufw')) return 'ufw';

  if (/rhel|centos|fedora|rocky|almalinux/.test(family) && has('firewalld')) return 'firewalld';

  return 'nftables';
}

export interface UfwStatusRule {
  number: number;
  to: string;
  action: string;
  direction: string;
  from: string;
  comment: string | null;
  v6: boolean;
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

export interface UfwAddedRule {
  /** The `ufw …` line as ufw prints it. */
  line: string;
  action: string;
  port: string | null;
  protocol: 'tcp' | 'udp' | 'any';
  source: string | null;
  comment: string | null;
}

/**
 * `ufw show added` (rules of an inactive ufw): `ufw allow 443/tcp comment '…'`,
 * `ufw deny from 192.0.2.0/24 to any port 5432 proto tcp`, `ufw allow 60000:61000/udp`.
 */
export function parseUfwAdded(raw: string | undefined): UfwAddedRule[] {
  const result: UfwAddedRule[] = [];

  for (const rawLine of (raw ?? '').split('\n')) {
    const line = rawLine.trim();
    const match = /^ufw (allow|deny|reject|limit)\b(.*)$/.exec(line);

    if (!match) continue;

    const rest = match[2];
    const comment = /comment '(.*)'$/.exec(rest)?.[1] ?? null;
    const body = rest.replace(/\s*comment '.*'$/, '');
    const short = /(?:^|\s)(\d{1,5}(?::\d{1,5})?)\/(tcp|udp)(?:\s|$)/.exec(body);
    const portMatch = /\bport (\d{1,5}(?::\d{1,5})?)\b/.exec(body);
    const proto = /\bproto (tcp|udp)\b/.exec(body)?.[1];
    const from = /\bfrom (\S+)/.exec(body)?.[1];

    result.push({
      line,
      action: match[1],
      port: (short?.[1] ?? portMatch?.[1] ?? null)?.replace(':', '-') ?? null,
      protocol: (short?.[2] ?? proto ?? 'any') as 'tcp' | 'udp' | 'any',
      source: from && from !== 'any' ? from : null,
      comment,
    });
  }

  return result;
}

/** `Default: deny (incoming), allow (outgoing), disabled (routed)` of `ufw status verbose`. */
export function parseUfwDefaultIncoming(raw: string | undefined): string | null {
  const match = /Default:\s*([a-z]+)\s*\(incoming\)/i.exec(raw ?? '');

  return match ? match[1].toLowerCase() : null;
}

export interface FirewalldZoneInfo {
  zone: string | null;
  target: string | null;
  services: string[];
  ports: string[];
  richRules: string[];
  masquerade: boolean;
}

/** `firewall-cmd --list-all`. */
export function parseFirewalldListAll(raw: string | undefined): FirewalldZoneInfo | null {
  const text = raw ?? '';

  if (!text.trim()) return null;

  const lines = text.split('\n');
  const zone = /^(\S+)/.exec(lines[0] ?? '')?.[1] ?? null;
  const field = (name: string) => {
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
    services: field('services').split(/\s+/).filter(Boolean),
    ports: field('ports').split(/\s+/).filter(Boolean),
    richRules,
    masquerade: field('masquerade') === 'yes',
  };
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

/** Interface of the IPv4 default route (else IPv6), the one that must never go down. */
export function resolvePrimaryInterface(routes: readonly DetectedRoute[]): string | null {
  const v4 = routes.find((route) => route.destination === 'default' && route.family === 'ipv4' && route.device);
  const v6 = routes.find((route) => route.destination === 'default' && route.family === 'ipv6' && route.device);

  return v4?.device ?? v6?.device ?? null;
}

function parseJsonArray(raw: string | undefined): Record<string, unknown>[] {
  const text = (raw ?? '').trim();

  if (!text) return [];

  try {
    const parsed: unknown = JSON.parse(text);

    return Array.isArray(parsed)
      ? parsed.map((row) => asRecord(row)).filter((row): row is Record<string, unknown> => !!row)
      : [];
  } catch {
    return [];
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function asString(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function asNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}
