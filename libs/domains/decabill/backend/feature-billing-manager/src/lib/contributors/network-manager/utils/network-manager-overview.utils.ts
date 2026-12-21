import type { NetworkFirewallBackend } from '../constants/network-manager.constants';
import type {
  NetworkAddressDto,
  NetworkFirewallRuleDto,
  NetworkInterfaceDto,
  NetworkMasqueradeDto,
  NetworkRouteDto,
} from '../dto/network-manager.dto';

import {
  parseFirewallBackends,
  parseFirewalldListAll,
  parseForwarding,
  parseIpAddrJson,
  parseIpRouteJson,
  parseIpRuleJson,
  parseNetworkStack,
  parsePendingMarkers,
  parseSsListening,
  parseSshPorts,
  parseUfwDefaultIncoming,
  parseUfwAdded,
  parseUfwNumbered,
  resolveActiveFirewallBackend,
  resolveDefaultFirewallBackend,
  resolvePrimaryInterface,
  splitDetectSections,
  type DetectedFirewallBackend,
  type DetectedInterface,
  type DetectedListeningPort,
  type DetectedPolicyRule,
  type DetectedRoute,
  type UfwAddedRule,
  type UfwStatusRule,
} from './network-manager-detect.utils';
import { buildFirewalldRichRules, buildNftRule, parseNftDecabillRuleIds } from './network-manager-firewall.utils';
import {
  formatRulePort,
  type NetworkAddressSpec,
  type NetworkFirewallRuleSpec,
  type NetworkMasqueradeSpec,
  type NetworkRouteSpec,
} from './network-manager-validation.utils';

/** Everything the detection script reports, parsed. */
export interface NetworkHostState {
  os: string | null;
  toolingInstalled: boolean;
  interfaces: DetectedInterface[];
  routes: DetectedRoute[];
  policyRules: DetectedPolicyRule[];
  listeningPorts: DetectedListeningPort[];
  sshPorts: number[];
  forwarding: { ipv4: boolean; ipv6: boolean };
  networkStack: string[];
  backends: DetectedFirewallBackend[];
  activeBackend: NetworkFirewallBackend | null;
  defaultBackend: NetworkFirewallBackend;
  ufwRules: UfwStatusRule[];
  /** Rules of an inactive ufw (`ufw show added`). */
  ufwAdded: UfwAddedRule[];
  ufwDefaultIncoming: string | null;
  firewalld: ReturnType<typeof parseFirewalldListAll>;
  /** Permanent configuration of a firewalld that is not running (`firewall-offline-cmd --list-all`). */
  firewalldOffline: ReturnType<typeof parseFirewalldListAll>;
  /** Decabill rule ids in firewall.nft (also while the table is not loaded). */
  nftFileRuleIds: string[];
  nftDecabillRuleIds: string[];
  nftTableText: string;
  nftTables: string[];
  dockerDetected: boolean;
  primaryInterface: string | null;
  pendingChangeIds: string[];
  rolledBackChangeIds: string[];
  confirmedChangeIds: string[];
}

export function parseNetworkHostState(stdout: string): NetworkHostState {
  const sections = splitDetectSections(stdout);
  const routes = [...parseIpRouteJson(sections.route4, 'ipv4'), ...parseIpRouteJson(sections.route6, 'ipv6')];
  const backends = parseFirewallBackends(sections.fw);
  const markers = parsePendingMarkers(sections.pending);
  const os = sections.os?.trim() || null;

  return {
    os,
    toolingInstalled: sections.tooling?.trim() === 'installed',
    interfaces: parseIpAddrJson(sections.addr),
    routes,
    policyRules: [...parseIpRuleJson(sections.rule4, 'ipv4'), ...parseIpRuleJson(sections.rule6, 'ipv6')],
    listeningPorts: parseSsListening(sections.listen),
    sshPorts: parseSshPorts(sections.sshd),
    forwarding: parseForwarding(sections.forward),
    networkStack: parseNetworkStack(sections.stack),
    backends,
    activeBackend: resolveActiveFirewallBackend(backends),
    defaultBackend: resolveDefaultFirewallBackend(os ?? undefined, backends),
    ufwRules: parseUfwNumbered(sections.ufwn),
    ufwAdded: parseUfwAdded(sections.ufwadded),
    ufwDefaultIncoming: parseUfwDefaultIncoming(sections.ufw),
    firewalld: parseFirewalldListAll(sections.firewalld),
    firewalldOffline: parseFirewalldListAll(sections.firewalldoff),
    nftFileRuleIds: parseNftDecabillRuleIds(sections.nftfile ?? ''),
    nftDecabillRuleIds: parseNftDecabillRuleIds(sections.nft ?? ''),
    nftTableText: sections.nft ?? '',
    nftTables: (sections.nfttables ?? '')
      .split('\n')
      .map((line) => /^table\s+(\S+\s+\S+)$/.exec(line.trim())?.[1] ?? null)
      .filter((table): table is string => !!table),
    dockerDetected: sections.docker?.trim() === 'yes',
    primaryInterface: resolvePrimaryInterface(routes),
    pendingChangeIds: markers.pending,
    rolledBackChangeIds: markers.rolledBack,
    confirmedChangeIds: markers.confirmed,
  };
}

export interface ManagedRuleRow {
  id: string;
  backend: string;
  spec: NetworkFirewallRuleSpec;
  isProtected: boolean;
}

/**
 * Backend whose rules are listed and managed: the active firewall, else (firewall off) the one that already holds
 * Decabill rules, else the distribution default. Null when none of them is installed.
 */
export function resolveRulesBackend(
  state: Pick<NetworkHostState, 'activeBackend' | 'defaultBackend' | 'backends'>,
  managed: readonly Pick<ManagedRuleRow, 'backend'>[],
): NetworkFirewallBackend | null {
  if (state.activeBackend) return state.activeBackend;

  const installed = (name: string) => state.backends.some((backend) => backend.name === name);
  const staged = [...managed].reverse().find((row) => installed(row.backend));

  if (staged) return staged.backend as NetworkFirewallBackend;

  return installed(state.defaultBackend) ? state.defaultBackend : null;
}

/**
 * Firewall rules of `backend` (see {@link resolveRulesBackend}): Decabill rules (managed) merged with the host's own
 * rules (read-only). While that firewall is off its stored rules are listed (`ufw show added`, the permanent firewalld
 * configuration, the Decabill nftables file) with `inEffect: false`.
 */
export function buildFirewallRuleList(
  state: NetworkHostState,
  managed: readonly ManagedRuleRow[],
  rulesBackend: NetworkFirewallBackend | null = state.activeBackend,
): NetworkFirewallRuleDto[] {
  const inEffect = !!rulesBackend && rulesBackend === state.activeBackend;

  return listRules(state, managed, rulesBackend, inEffect).map((rule) => ({ ...rule, inEffect }));
}

function listRules(
  state: NetworkHostState,
  managed: readonly ManagedRuleRow[],
  backend: NetworkFirewallBackend | null,
  inEffect: boolean,
): Omit<NetworkFirewallRuleDto, 'inEffect'>[] {
  if (!backend) {
    return managed.map((row) => managedRuleDto(row, row.backend as NetworkFirewallBackend, false, ruleRaw(row)));
  }

  const own = managed.filter((row) => row.backend === backend);

  if (backend === 'ufw' && !inEffect) {
    const seen = new Set<string>();
    const result: Omit<NetworkFirewallRuleDto, 'inEffect'>[] = [];

    state.ufwAdded.forEach((line, index) => {
      const tag = /decabill:([a-f0-9-]{36})/.exec(line.comment ?? '')?.[1];
      const row = tag ? own.find((candidate) => candidate.id === tag) : undefined;

      if (row) {
        seen.add(row.id);
        result.push(managedRuleDto(row, 'ufw', false, line.line));

        return;
      }

      result.push(
        nativeRule(`native-${index + 1}`, 'ufw', line.line, {
          action:
            line.action === 'deny'
              ? 'deny'
              : line.action === 'reject'
                ? 'reject'
                : line.action === 'limit'
                  ? 'limit'
                  : 'allow',
          protocol: line.protocol,
          port: line.port,
          source: line.source,
          comment: line.comment,
        }),
      );
    });

    for (const row of own) {
      if (!seen.has(row.id)) result.push(managedRuleDto(row, 'ufw', true, ruleRaw(row)));
    }

    return result;
  }

  if (backend === 'ufw') {
    const seen = new Set<string>();
    const result: Omit<NetworkFirewallRuleDto, 'inEffect'>[] = [];

    for (const line of state.ufwRules) {
      const tag = /decabill:([a-f0-9-]{36})/.exec(line.comment ?? '')?.[1];
      const row = tag ? own.find((candidate) => candidate.id === tag) : undefined;

      if (row) {
        if (!seen.has(row.id)) {
          seen.add(row.id);
          result.push(managedRuleDto(row, 'ufw', false, ufwLineText(line)));
        }

        continue;
      }

      result.push(ufwNativeRule(line));
    }

    for (const row of own) {
      if (!seen.has(row.id)) result.push(managedRuleDto(row, 'ufw', true, ruleRaw(row)));
    }

    return result;
  }

  if (backend === 'firewalld') {
    const zone = inEffect ? state.firewalld : state.firewalldOffline;
    const hostRich = new Set((zone?.richRules ?? []).map(normalizeRich));
    const claimed = new Set<string>();
    const result: Omit<NetworkFirewallRuleDto, 'inEffect'>[] = [];

    for (const row of own) {
      const rich = buildFirewalldRichRules(row.spec).map(normalizeRich);
      const present = rich.every((rule) => hostRich.has(rule));

      rich.forEach((rule) => claimed.add(rule));
      result.push(managedRuleDto(row, 'firewalld', !present, rich.join('\n')));
    }

    (zone?.services ?? []).forEach((service, index) =>
      result.push(nativeRule(`native-service-${index}`, 'firewalld', `service ${service}`, { comment: service })),
    );
    (zone?.ports ?? []).forEach((portSpec, index) => {
      const [port, protocol] = portSpec.split('/');

      result.push(
        nativeRule(`native-port-${index}`, 'firewalld', `port ${portSpec}`, {
          port: port.replace(':', '-'),
          protocol: protocol === 'udp' ? 'udp' : 'tcp',
        }),
      );
    });
    (zone?.richRules ?? []).forEach((rich, index) => {
      if (!claimed.has(normalizeRich(rich))) result.push(firewalldNativeRich(`native-rich-${index}`, rich));
    });

    return result;
  }

  const present = new Set(inEffect ? state.nftDecabillRuleIds : state.nftFileRuleIds);
  const protectedRule = nativeRule('protected', 'nftables', 'tcp dport { protected ports } accept', {
    comment: 'SSH / node agent',
  });

  protectedRule.protected = true;

  return [
    protectedRule,
    ...own.map((row) => managedRuleDto(row, 'nftables', !present.has(row.id), buildNftRule(row.spec, row.id))),
  ];
}

function managedRuleDto(
  row: ManagedRuleRow,
  backend: NetworkFirewallBackend,
  missing: boolean,
  raw: string,
): Omit<NetworkFirewallRuleDto, 'inEffect'> {
  return {
    id: row.id,
    managed: true,
    protected: row.isProtected,
    backend,
    direction: 'in',
    action: row.spec.action,
    protocol: row.spec.protocol,
    port: formatRulePort(row.spec),
    source: row.spec.source,
    family: row.spec.family,
    comment: row.spec.comment || null,
    raw,
    missing,
  };
}

function ruleRaw(row: ManagedRuleRow): string {
  return row.backend === 'firewalld' ? buildFirewalldRichRules(row.spec).join('\n') : buildNftRule(row.spec, null);
}

function nativeRule(
  id: string,
  backend: NetworkFirewallBackend,
  raw: string,
  values: Partial<Pick<NetworkFirewallRuleDto, 'action' | 'protocol' | 'port' | 'source' | 'family' | 'comment'>> = {},
): Omit<NetworkFirewallRuleDto, 'inEffect'> {
  return {
    id,
    managed: false,
    protected: false,
    backend,
    direction: 'in',
    action: values.action ?? 'allow',
    protocol: values.protocol ?? 'any',
    port: values.port ?? null,
    source: values.source ?? null,
    family: values.family ?? 'both',
    comment: values.comment ?? null,
    raw,
    missing: false,
  };
}

function ufwLineText(line: UfwStatusRule): string {
  return `${line.to}  ${line.action} ${line.direction}  ${line.from}`.replace(/\s+/g, ' ').trim();
}

function ufwNativeRule(line: UfwStatusRule): Omit<NetworkFirewallRuleDto, 'inEffect'> {
  const to = line.to.replace(/\s*\(v6\)/, '').trim();
  const match = /^(\d+(?:[:,]\d+)*)(?:\/(tcp|udp))?/.exec(to);
  const from = line.from.replace(/\s*\(v6\)/, '').trim();

  return nativeRule(`native-${line.number}`, 'ufw', ufwLineText(line), {
    action:
      line.action === 'DENY'
        ? 'deny'
        : line.action === 'REJECT'
          ? 'reject'
          : line.action === 'LIMIT'
            ? 'limit'
            : 'allow',
    protocol: match?.[2] === 'udp' ? 'udp' : match?.[2] === 'tcp' ? 'tcp' : 'any',
    port: match ? match[1].replace(':', '-') : null,
    source: /^Anywhere/i.test(from) ? null : from,
    family: line.v6 ? 'ipv6' : 'both',
    comment: line.comment,
  });
}

function firewalldNativeRich(id: string, rich: string): Omit<NetworkFirewallRuleDto, 'inEffect'> {
  const action = /\breject\b/.test(rich) ? 'reject' : /\bdrop\b/.test(rich) ? 'deny' : 'allow';
  const port = /port port="([^"]+)"/.exec(rich)?.[1] ?? null;
  const protocol =
    /protocol="(tcp|udp)"/.exec(rich)?.[1] ?? (/protocol value="(ipv6-)?icmp"/.test(rich) ? 'icmp' : 'any');
  const source = /source address="([^"]+)"/.exec(rich)?.[1] ?? null;
  const family = /family="ipv6"/.test(rich) ? 'ipv6' : /family="ipv4"/.test(rich) ? 'ipv4' : 'both';

  return nativeRule(id, 'firewalld', rich, {
    action,
    port,
    protocol: protocol as NetworkFirewallRuleDto['protocol'],
    source,
    family,
  });
}

function normalizeRich(rich: string): string {
  return rich.replace(/\s+/g, ' ').trim();
}

export interface ManagedEntryRow {
  id: string;
  kind: 'address' | 'route' | 'forwarding' | 'masquerade';
  spec: Record<string, unknown>;
}

export function buildInterfaceList(
  state: NetworkHostState,
  entries: readonly ManagedEntryRow[],
): NetworkInterfaceDto[] {
  const managedAddresses = entries.filter((entry) => entry.kind === 'address');

  return state.interfaces.map((iface) => {
    const primary = iface.name === state.primaryInterface;
    let firstV4 = true;
    let firstV6 = true;
    const addresses = iface.addresses.map((address): NetworkAddressDto => {
      const cidr = `${address.address}/${address.prefixLength}`;
      const entry = managedAddresses.find(
        (candidate) => candidate.spec['interface'] === iface.name && candidate.spec['address'] === cidr,
      );
      let isProtected = false;

      if (primary && !entry && address.scope === 'global') {
        if (address.family === 'ipv4' && firstV4) {
          isProtected = true;
          firstV4 = false;
        } else if (address.family === 'ipv6' && firstV6) {
          isProtected = true;
          firstV6 = false;
        }
      }

      return {
        address: address.address,
        prefixLength: address.prefixLength,
        family: address.family,
        scope: address.scope,
        dynamic: address.dynamic,
        managed: !!entry,
        entryId: entry?.id ?? null,
        protected: isProtected,
      };
    });

    return {
      name: iface.name,
      state: iface.state,
      mac: iface.mac,
      mtu: iface.mtu,
      loopback: iface.loopback,
      primary,
      addresses,
      rxBytes: iface.rxBytes,
      txBytes: iface.txBytes,
      rxPackets: iface.rxPackets,
      txPackets: iface.txPackets,
    };
  });
}

export function buildRouteList(state: NetworkHostState, entries: readonly ManagedEntryRow[]): NetworkRouteDto[] {
  const managedRoutes = entries.filter((entry) => entry.kind === 'route');

  return state.routes.map((route) => {
    const entry = managedRoutes.find((candidate) => routeMatches(candidate.spec as unknown as NetworkRouteSpec, route));

    return {
      destination: route.destination,
      gateway: route.gateway,
      device: route.device,
      metric: route.metric,
      protocol: route.protocol,
      family: route.family,
      managed: !!entry,
      entryId: entry?.id ?? null,
    };
  });
}

/** Host route that a managed route entry produced (`ip` drops a /32 or /128 suffix of host routes). */
export function routeMatches(spec: NetworkRouteSpec, route: DetectedRoute): boolean {
  const destination = route.destination.includes('/')
    ? route.destination
    : `${route.destination}/${route.family === 'ipv4' ? 32 : 128}`;

  return (
    destination === spec.destination &&
    (spec.gateway === null || spec.gateway === route.gateway) &&
    (spec.interface === null || spec.interface === route.device) &&
    (spec.metric === null || spec.metric === route.metric)
  );
}

export function buildMasqueradeList(entries: readonly ManagedEntryRow[]): NetworkMasqueradeDto[] {
  return entries
    .filter((entry) => entry.kind === 'masquerade')
    .map((entry) => {
      const spec = entry.spec as unknown as NetworkMasqueradeSpec;

      return { id: entry.id, interface: spec.interface, source: spec.source, family: spec.family };
    });
}

/** State file content of the managed entries (optionally with one more or one less entry). */
export function collectStateEntries(entries: readonly ManagedEntryRow[]): {
  addresses: NetworkAddressSpec[];
  routes: NetworkRouteSpec[];
  forwarding: { ipv4: boolean; ipv6: boolean };
  masquerades: NetworkMasqueradeSpec[];
} {
  return {
    addresses: entries
      .filter((entry) => entry.kind === 'address')
      .map((entry) => entry.spec as unknown as NetworkAddressSpec),
    routes: entries.filter((entry) => entry.kind === 'route').map((entry) => entry.spec as unknown as NetworkRouteSpec),
    forwarding: {
      ipv4: entries.some((entry) => entry.kind === 'forwarding' && entry.spec['family'] === 'ipv4'),
      ipv6: entries.some((entry) => entry.kind === 'forwarding' && entry.spec['family'] === 'ipv6'),
    },
    masquerades: entries
      .filter((entry) => entry.kind === 'masquerade')
      .map((entry) => entry.spec as unknown as NetworkMasqueradeSpec),
  };
}
