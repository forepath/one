import {
  INTERCONNECT_APPLY_BIN,
  INTERCONNECT_CONF_FILE,
  INTERCONNECT_FRR_MANAGED_MARKER,
  INTERCONNECT_INTERFACE_NAME_PATTERN,
  INTERCONNECT_NFT_TABLE,
  INTERCONNECT_PRIVATE_KEY_FILE,
  INTERCONNECT_SYSTEM_FRR_CONF,
} from '../constants/interconnect.constants';

import {
  buildWireguardProbeScript,
  INTERCONNECT_APPLY_PROGRAM_SHA256,
  INTERCONNECT_WIREGUARD_UNAVAILABLE_MARKER,
} from './interconnect-scripts.utils';
import { isValidationError, validateWireguardKey } from './interconnect-validation.utils';

/**
 * Read-only detection of the Interconnect state of a host in one command (sections separated by `@@<name>` lines,
 * like the Network Manager detection), plus pure parsers. Private and pre-shared keys never leave the host: the
 * `wg show all dump` columns that carry them are blanked on the host.
 */

export const INTERCONNECT_DETECT_SECTIONS = [
  'tooling',
  'wg',
  'pubkey',
  'probe',
  'wgdump',
  'links',
  'nft',
  'frr',
  'ospf',
  'bgp',
  'bfd',
] as const;

export type InterconnectDetectSection = (typeof INTERCONNECT_DETECT_SECTIONS)[number];

const DIC_LOOP =
  'for D in /sys/class/net/dic-*; do [ -e "$D" ] || continue; I="${D##*/}"; [[ "$I" =~ ^dic-[0-9a-f]{8}$ ]] || continue;';

export const INTERCONNECT_DETECT_SCRIPT = [
  'export LC_ALL=C',
  `echo @@tooling; if [ -x ${INTERCONNECT_APPLY_BIN} ]; then echo installed; echo "sha256 $(sha256sum ${INTERCONNECT_APPLY_BIN} 2> /dev/null | cut -c1-64)"; else echo missing; fi; [ -f ${INTERCONNECT_CONF_FILE} ] && echo conf || true`,
  'echo @@wg; if command -v wg > /dev/null 2>&1; then echo yes; else echo no; fi',
  `echo @@pubkey; if command -v wg > /dev/null 2>&1 && [ -s ${INTERCONNECT_PRIVATE_KEY_FILE} ]; then wg pubkey < ${INTERCONNECT_PRIVATE_KEY_FILE} 2> /dev/null || true; fi`,
  'echo @@probe',
  buildWireguardProbeScript(),
  // Interface lines carry the private key (column 2), peer lines the pre-shared key (column 3): blanked here.
  // mawk of Debian 12 and older knows no {8}: the length is checked on its own.
  'echo @@wgdump; if command -v wg > /dev/null 2>&1; then wg show all dump 2> /dev/null | awk -F \'\\t\' \'BEGIN { OFS = "\\t" } NF == 5 { $2 = "-" } NF == 9 { $3 = "-" } length($1) == 12 && $1 ~ /^dic-[0-9a-f]+$/ { print }\' | head -n 2000; fi',
  `echo @@links; ${DIC_LOOP} ip -j -d -s link show dev "$I" 2> /dev/null; echo; done`,
  `echo @@nft; nft -j list table inet ${INTERCONNECT_NFT_TABLE} 2> /dev/null || true`,
  'echo @@frr',
  'if command -v vtysh > /dev/null 2>&1; then echo installed; else echo missing; fi',
  'systemctl is-active --quiet frr 2> /dev/null && echo active || true',
  `if [ -f ${INTERCONNECT_SYSTEM_FRR_CONF} ]; then if grep -qxF '${INTERCONNECT_FRR_MANAGED_MARKER}' ${INTERCONNECT_SYSTEM_FRR_CONF}; then echo managed; elif grep -qE '^[[:space:]]*(router|interface|ip route|ipv6 route)[[:space:]]' ${INTERCONNECT_SYSTEM_FRR_CONF}; then echo foreign; fi; fi`,
  "echo @@ospf; if command -v vtysh > /dev/null 2>&1 && systemctl is-active --quiet frr 2> /dev/null; then timeout 10 vtysh -c 'show ip ospf neighbor json' 2> /dev/null || true; fi",
  "echo @@bgp; if command -v vtysh > /dev/null 2>&1 && systemctl is-active --quiet frr 2> /dev/null; then timeout 10 vtysh -c 'show bgp summary json' 2> /dev/null || true; fi",
  "echo @@bfd; if command -v vtysh > /dev/null 2>&1 && systemctl is-active --quiet frr 2> /dev/null; then timeout 10 vtysh -c 'show bfd peers json' 2> /dev/null || true; fi",
  'echo @@end',
].join('\n');

export function splitInterconnectDetectSections(stdout: string): Partial<Record<InterconnectDetectSection, string>> {
  const sections: Partial<Record<InterconnectDetectSection, string>> = {};
  let current: InterconnectDetectSection | null = null;
  let buffer: string[] = [];
  const flush = () => {
    if (current) sections[current] = buffer.join('\n');
  };

  for (const line of stdout.split('\n')) {
    const match = /^@@([a-z0-9]+)$/.exec(line.trim());

    if (match) {
      flush();
      current = (INTERCONNECT_DETECT_SECTIONS as readonly string[]).includes(match[1])
        ? (match[1] as InterconnectDetectSection)
        : null;
      buffer = [];
      continue;
    }

    if (current) buffer.push(line);
  }

  flush();

  return sections;
}

// ---- WireGuard ----

export interface DetectedWireguardPeer {
  publicKey: string;
  endpoint: string | null;
  allowedIps: string[];
  /** Unix seconds of the latest handshake (null: never). */
  latestHandshake: number | null;
  rxBytes: number;
  txBytes: number;
  keepalive: number | null;
}

export interface DetectedWireguardInterface {
  interface: string;
  publicKey: string | null;
  listenPort: number | null;
  peers: DetectedWireguardPeer[];
}

function toInt(value: string | undefined): number | null {
  if (!value || !/^\d+$/.test(value)) return null;

  const parsed = Number.parseInt(value, 10);

  return Number.isSafeInteger(parsed) ? parsed : null;
}

function wireguardKey(value: string | undefined): string | null {
  const key = validateWireguardKey(value);

  return isValidationError(key) ? null : key.value;
}

/** `wg show all dump` (with the key columns blanked; any key-looking value there is dropped anyway). */
export function parseWireguardDump(raw: string | undefined): DetectedWireguardInterface[] {
  const byInterface = new Map<string, DetectedWireguardInterface>();

  for (const line of (raw ?? '').split('\n')) {
    const fields = line.split('\t');
    const iface = fields[0]?.trim();

    if (!iface || !INTERCONNECT_INTERFACE_NAME_PATTERN.test(iface)) continue;

    if (fields.length === 5) {
      byInterface.set(iface, {
        interface: iface,
        publicKey: wireguardKey(fields[2]),
        listenPort: toInt(fields[3]),
        peers: byInterface.get(iface)?.peers ?? [],
      });
      continue;
    }

    if (fields.length !== 9) continue;

    const publicKey = wireguardKey(fields[1]);

    if (!publicKey) continue;

    const entry = byInterface.get(iface) ?? { interface: iface, publicKey: null, listenPort: null, peers: [] };
    const handshake = toInt(fields[5]);
    const keepalive = toInt(fields[8]);

    entry.peers.push({
      publicKey,
      endpoint: fields[3] && fields[3] !== '(none)' ? fields[3] : null,
      allowedIps: fields[4] && fields[4] !== '(none)' ? fields[4].split(',').filter(Boolean) : [],
      latestHandshake: handshake && handshake > 0 ? handshake : null,
      rxBytes: toInt(fields[6]) ?? 0,
      txBytes: toInt(fields[7]) ?? 0,
      keepalive: keepalive && keepalive > 0 ? keepalive : null,
    });
    byInterface.set(iface, entry);
  }

  return [...byInterface.values()];
}

// ---- links ----

export interface DetectedInterconnectLink {
  name: string;
  /** `wireguard`, `gre`, `ip6gre`, `gretap`, `ip6gretap`, `vxlan` or what the kernel reports. */
  kind: string | null;
  state: string;
  up: boolean;
  mtu: number | null;
  local: string | null;
  remote: string | null;
  vni: number | null;
  port: number | null;
  key: number | null;
  rxBytes: number | null;
  txBytes: number | null;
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

/** GRE keys are printed as number or dotted quad (`0.0.0.42`). */
function greKey(value: unknown): number | null {
  if (typeof value === 'number') return value;

  if (typeof value === 'string' && /^\d{1,3}(?:\.\d{1,3}){3}$/.test(value)) {
    return value.split('.').reduce((acc, part) => acc * 256 + Number.parseInt(part, 10), 0);
  }

  return typeof value === 'string' && /^\d+$/.test(value) ? Number.parseInt(value, 10) : null;
}

/** Parses every JSON array in the text (one `ip -j` call per interface). */
function parseJsonArrays(raw: string | undefined): Record<string, unknown>[] {
  const rows: Record<string, unknown>[] = [];

  for (const line of (raw ?? '').split('\n')) {
    const text = line.trim();

    if (!text.startsWith('[')) continue;

    try {
      const parsed: unknown = JSON.parse(text);

      if (Array.isArray(parsed)) {
        rows.push(...parsed.map((row) => asRecord(row)).filter((row): row is Record<string, unknown> => !!row));
      }
    } catch {
      // Ignore broken output of one interface.
    }
  }

  return rows;
}

/** `ip -j -d -s link show dev dic-*` (one array per interface). */
export function parseInterconnectLinks(raw: string | undefined): DetectedInterconnectLink[] {
  return parseJsonArrays(raw)
    .map((row): DetectedInterconnectLink | null => {
      const name = asString(row['ifname']);

      if (!name || !INTERCONNECT_INTERFACE_NAME_PATTERN.test(name)) return null;

      const linkinfo = asRecord(row['linkinfo']);
      const data = asRecord(linkinfo?.['info_data']);
      const flags = Array.isArray(row['flags']) ? (row['flags'] as unknown[]).map(String) : [];
      const stats = asRecord(row['stats64']) ?? asRecord(row['stats']);

      return {
        name,
        kind: asString(linkinfo?.['info_kind']),
        state: asString(row['operstate']) ?? 'UNKNOWN',
        up: flags.includes('UP'),
        mtu: asNumber(row['mtu']),
        local: asString(data?.['local']),
        remote: asString(data?.['remote']),
        vni: asNumber(data?.['id']),
        port: asNumber(data?.['port']),
        key: greKey(data?.['okey'] ?? data?.['ikey'] ?? data?.['key']),
        rxBytes: asNumber(asRecord(stats?.['rx'])?.['bytes']),
        txBytes: asNumber(asRecord(stats?.['tx'])?.['bytes']),
      };
    })
    .filter((entry): entry is DetectedInterconnectLink => !!entry);
}

// ---- nftables ----

/** `nft -j list table inet decabill_ic`: whether the table is loaded and how many rules it has. */
export function parseInterconnectNft(raw: string | undefined): { loaded: boolean; ruleCount: number } {
  const text = (raw ?? '').trim();

  if (!text) return { loaded: false, ruleCount: 0 };

  try {
    const parsed = asRecord(JSON.parse(text));
    const items = Array.isArray(parsed?.['nftables']) ? (parsed?.['nftables'] as unknown[]) : [];
    const loaded = items.some((item) => {
      const table = asRecord(asRecord(item)?.['table']);

      return table?.['name'] === INTERCONNECT_NFT_TABLE && table?.['family'] === 'inet';
    });

    return { loaded, ruleCount: items.filter((item) => !!asRecord(asRecord(item)?.['rule'])).length };
  } catch {
    return { loaded: false, ruleCount: 0 };
  }
}

// ---- FRR ----

export interface DetectedFrrState {
  installed: boolean;
  active: boolean;
  /** frr.conf is Decabill's. */
  managed: boolean;
  /** frr.conf has routing configuration Decabill did not write (dynamic mode refused). */
  foreign: boolean;
  ospfNeighbors: { neighborId: string; state: string; interface: string | null }[];
  bgpPeers: { address: string; state: string; prefixesReceived: number | null }[];
  bfdPeers: { peer: string; status: string }[];
}

function parseJsonObject(raw: string | undefined): unknown {
  const text = (raw ?? '').trim();

  if (!text) return null;

  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export function parseFrrState(sections: Partial<Record<InterconnectDetectSection, string>>): DetectedFrrState {
  const flags = new Set((sections.frr ?? '').split('\n').map((line) => line.trim()));
  const ospf = asRecord(asRecord(parseJsonObject(sections.ospf))?.['neighbors']);
  const ospfNeighbors: DetectedFrrState['ospfNeighbors'] = [];

  for (const [neighborId, entries] of Object.entries(ospf ?? {})) {
    for (const entry of Array.isArray(entries) ? entries : []) {
      const record = asRecord(entry);
      const iface = asString(record?.['ifaceName'])?.split(':')[0] ?? null;

      ospfNeighbors.push({
        neighborId,
        state: asString(record?.['nbrState']) ?? asString(record?.['state']) ?? 'unknown',
        interface: iface,
      });
    }
  }

  const bgp = asRecord(parseJsonObject(sections.bgp));
  const bgpPeers: DetectedFrrState['bgpPeers'] = [];

  for (const familyKey of ['ipv4Unicast', 'ipv6Unicast']) {
    const peers = asRecord(asRecord(bgp?.[familyKey])?.['peers']);

    for (const [address, value] of Object.entries(peers ?? {})) {
      const record = asRecord(value);

      if (bgpPeers.some((peer) => peer.address === address)) continue;

      bgpPeers.push({
        address,
        state: asString(record?.['state']) ?? 'unknown',
        prefixesReceived: asNumber(record?.['pfxRcd']) ?? asNumber(record?.['prefixReceivedCount']),
      });
    }
  }

  const bfdRaw = parseJsonObject(sections.bfd);
  const bfdPeers = (Array.isArray(bfdRaw) ? bfdRaw : [])
    .map((entry) => asRecord(entry))
    .filter((entry): entry is Record<string, unknown> => !!entry && !!asString(entry['peer']))
    .map((entry) => ({ peer: asString(entry['peer']) as string, status: asString(entry['status']) ?? 'unknown' }));

  return {
    installed: flags.has('installed'),
    active: flags.has('active'),
    managed: flags.has('managed'),
    foreign: flags.has('foreign'),
    ospfNeighbors,
    bgpPeers,
    bfdPeers,
  };
}

// ---- whole detection ----

export interface InterconnectDetectResult {
  toolingInstalled: boolean;
  /** The apply program on the host differs from this release (reinstalled automatically). */
  toolingOutdated: boolean;
  configured: boolean;
  wireguardTools: boolean;
  /** WireGuard links can be created (false on EL10 with RHEL-84185). */
  wireguardAvailable: boolean;
  publicKey: string | null;
  wireguard: DetectedWireguardInterface[];
  links: DetectedInterconnectLink[];
  policy: { loaded: boolean; ruleCount: number };
  frr: DetectedFrrState;
}

export function parseInterconnectDetect(stdout: string): InterconnectDetectResult {
  const sections = splitInterconnectDetectSections(stdout);
  const tooling = (sections.tooling ?? '').split('\n').map((line) => line.trim());
  const wireguardTools = (sections.wg ?? '').trim() === 'yes';
  const probeLines = (sections.probe ?? '').split('\n').map((line) => line.trim());
  // Hosts without sha256sum print no hash and keep counting as installed.
  const hashLine = tooling.find((line) => line.startsWith('sha256 '));
  const toolingOutdated = hashLine !== undefined && hashLine !== `sha256 ${INTERCONNECT_APPLY_PROGRAM_SHA256}`;

  return {
    // An outdated apply program counts as missing: the idempotent install replaces it (keeping the host key).
    toolingInstalled: tooling.includes('installed') && !toolingOutdated,
    toolingOutdated,
    configured: tooling.includes('conf'),
    wireguardTools,
    wireguardAvailable: wireguardTools && !probeLines.includes(INTERCONNECT_WIREGUARD_UNAVAILABLE_MARKER),
    publicKey: wireguardKey((sections.pubkey ?? '').trim().split('\n')[0]?.trim()),
    wireguard: parseWireguardDump(sections.wgdump),
    links: parseInterconnectLinks(sections.links),
    policy: parseInterconnectNft(sections.nft),
    frr: parseFrrState(sections),
  };
}

/**
 * Health of a link from the detection: WireGuard links are up with a recent handshake (`staleSeconds`), other
 * transports when the interface is up. `unknown` when the interface is missing.
 */
export function linkHealth(
  interfaceName: string,
  detect: Pick<InterconnectDetectResult, 'wireguard' | 'links'>,
  options: { nowSeconds: number; staleSeconds: number; transport: string },
): {
  status: 'up' | 'down' | 'unknown';
  lastHandshakeAt: Date | null;
  rxBytes: number | null;
  txBytes: number | null;
} {
  const link = detect.links.find((entry) => entry.name === interfaceName);

  if (!link) return { status: 'unknown', lastHandshakeAt: null, rxBytes: null, txBytes: null };

  if (options.transport === 'wireguard') {
    const peer = detect.wireguard.find((entry) => entry.interface === interfaceName)?.peers[0];
    const handshake = peer?.latestHandshake ?? null;
    const fresh = handshake !== null && options.nowSeconds - handshake <= options.staleSeconds;

    return {
      status: link.up && fresh ? 'up' : 'down',
      lastHandshakeAt: handshake !== null ? new Date(handshake * 1000) : null,
      rxBytes: peer?.rxBytes ?? link.rxBytes,
      txBytes: peer?.txBytes ?? link.txBytes,
    };
  }

  return {
    status: link.up && link.state !== 'DOWN' ? 'up' : 'down',
    lastHandshakeAt: null,
    rxBytes: link.rxBytes,
    txBytes: link.txBytes,
  };
}
