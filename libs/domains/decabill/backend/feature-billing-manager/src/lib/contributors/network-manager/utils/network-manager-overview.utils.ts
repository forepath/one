import type { NetworkFirewallBackend } from '../constants/network-manager.constants';
import type {
  NetworkAddressDto,
  NetworkBondDto,
  NetworkFirewallRuleDto,
  NetworkInterfaceDto,
  NetworkMasqueradeDto,
  NetworkRouteDto,
  NetworkVlanDto,
} from '../dto/network-manager.dto';

import {
  cidrContainsAddress,
  ETHERNET_INTERFACE_KINDS,
  classifyPrivateNetworks,
  mergeLinkDetails,
  parseFirewallBackends,
  parseFirewalldListAll,
  parseForwarding,
  parseIpAddrJson,
  parseIpLinkJson,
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
  ufwInterfaceName,
  type DetectedFirewallBackend,
  type DetectedInterface,
  type DetectedListeningPort,
  type DetectedPolicyRule,
  type DetectedPrivateNetwork,
  type DetectedRoute,
  type UfwAddedRule,
  type UfwStatusRule,
} from './network-manager-detect.utils';
import {
  buildFirewalldRichRules,
  buildNftRule,
  describeFirewalldRule,
  firewalldRuleKind,
  parseNftDecabillRuleIds,
} from './network-manager-firewall.utils';
import { resolveNetworkInterfaceOwner, type NetworkRowOwner } from './network-manager-interface-owners.utils';
import {
  formatRulePort,
  ruleChain,
  type NetworkAddressSpec,
  type NetworkBondSpec,
  type NetworkFirewallRuleSpec,
  type NetworkMasqueradeSpec,
  type NetworkRouteSpec,
  type NetworkVlanSpec,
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
  /** Decabill zone and policies of firewalld (runtime while it runs, else permanent). */
  firewalldDecabill: {
    zone: ReturnType<typeof parseFirewalldListAll>;
    forwardPolicy: ReturnType<typeof parseFirewalldListAll>;
    reversePolicy: ReturnType<typeof parseFirewalldListAll>;
  };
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
  /**
   * Private subnets the server is attached to (see {@link classifyPrivateNetworks}); without the provider's private IP
   * here, the module API adds it ({@link withProviderPrivateIp}).
   */
  privateNetworks: DetectedPrivateNetwork[];
}

export function parseNetworkHostState(stdout: string): NetworkHostState {
  const sections = splitDetectSections(stdout);
  const routes = [...parseIpRouteJson(sections.route4, 'ipv4'), ...parseIpRouteJson(sections.route6, 'ipv6')];
  const backends = parseFirewallBackends(sections.fw);
  const markers = parsePendingMarkers(sections.pending);
  const os = sections.os?.trim() || null;
  const interfaces = mergeLinkDetails(parseIpAddrJson(sections.addr), parseIpLinkJson(sections.link));
  const primaryInterface = resolvePrimaryInterface(routes);

  return {
    os,
    toolingInstalled: sections.tooling?.trim() === 'installed',
    interfaces,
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
    firewalldDecabill: {
      zone: parseFirewalldListAll(sections.fwzone),
      forwardPolicy: parseFirewalldListAll(sections.fwfwd),
      reversePolicy: parseFirewalldListAll(sections.fwrev),
    },
    nftFileRuleIds: parseNftDecabillRuleIds(sections.nftfile ?? ''),
    nftDecabillRuleIds: parseNftDecabillRuleIds(sections.nft ?? ''),
    nftTableText: sections.nft ?? '',
    nftTables: (sections.nfttables ?? '')
      .split('\n')
      .map((line) => /^table\s+(\S+\s+\S+)$/.exec(line.trim())?.[1] ?? null)
      .filter((table): table is string => !!table),
    dockerDetected: sections.docker?.trim() === 'yes',
    primaryInterface,
    pendingChangeIds: markers.pending,
    rolledBackChangeIds: markers.rolledBack,
    confirmedChangeIds: markers.confirmed,
    privateNetworks: classifyPrivateNetworks({
      interfaces,
      routes,
      primaryInterface,
      isOwnedInterface: (name) => !!resolveNetworkInterfaceOwner(name),
    }),
  };
}

/** Host state with the private networks re-classified including the provider's private IP. */
export function withProviderPrivateIp(state: NetworkHostState, providerPrivateIp: string | null): NetworkHostState {
  if (!providerPrivateIp) return state;

  return {
    ...state,
    privateNetworks: classifyPrivateNetworks({
      interfaces: state.interfaces,
      routes: state.routes,
      primaryInterface: state.primaryInterface,
      providerPrivateIp,
      isOwnedInterface: (name) => !!resolveNetworkInterfaceOwner(name),
    }),
  };
}

export interface ManagedRuleRow {
  id: string;
  backend: string;
  spec: NetworkFirewallRuleSpec;
  isProtected: boolean;
  /** Owning module (rows created through the module API); null or absent = customer / admin rule. */
  owner?: NetworkRowOwner | null;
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
          chain: line.route ? 'forward' : 'input',
          inInterface: line.inInterface,
          outInterface: line.outInterface,
          destination: line.destination,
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
      const kind = firewalldRuleKind(row.spec);
      const raw = describeFirewalldRule(row.spec).join('\n');

      if (kind === 'zone-interface') {
        const present = (state.firewalldDecabill.zone?.interfaces ?? []).includes(row.spec.inInterface ?? '');

        result.push(managedRuleDto(row, 'firewalld', !present, raw));
        continue;
      }

      if (kind === 'forward-out' || kind === 'forward-in') {
        const policy =
          kind === 'forward-out' ? state.firewalldDecabill.forwardPolicy : state.firewalldDecabill.reversePolicy;
        const policyRich = new Set((policy?.richRules ?? []).map(normalizeRich));
        const present = buildFirewalldRichRules(row.spec).every((rule) => policyRich.has(normalizeRich(rule)));

        result.push(managedRuleDto(row, 'firewalld', !present, raw));
        continue;
      }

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
  const chain = ruleChain(row.spec);

  return {
    id: row.id,
    managed: true,
    protected: row.isProtected,
    backend,
    direction: chain === 'forward' ? 'forward' : 'in',
    chain,
    action: row.spec.action,
    protocol: row.spec.protocol,
    port: formatRulePort(row.spec),
    source: row.spec.source,
    destination: row.spec.destination ?? null,
    inInterface: row.spec.inInterface ?? null,
    outInterface: row.spec.outInterface ?? null,
    family: row.spec.family,
    comment: row.spec.comment || null,
    raw,
    missing,
    owner: row.owner ?? null,
  };
}

function ruleRaw(row: ManagedRuleRow): string {
  return row.backend === 'firewalld' ? describeFirewalldRule(row.spec).join('\n') : buildNftRule(row.spec, null);
}

function nativeRule(
  id: string,
  backend: NetworkFirewallBackend,
  raw: string,
  values: Partial<
    Pick<
      NetworkFirewallRuleDto,
      | 'action'
      | 'protocol'
      | 'port'
      | 'source'
      | 'family'
      | 'comment'
      | 'chain'
      | 'inInterface'
      | 'outInterface'
      | 'destination'
    >
  > = {},
): Omit<NetworkFirewallRuleDto, 'inEffect'> {
  const chain = values.chain ?? 'input';

  return {
    id,
    managed: false,
    protected: false,
    backend,
    direction: chain === 'forward' ? 'forward' : 'in',
    chain,
    action: values.action ?? 'allow',
    protocol: values.protocol ?? 'any',
    port: values.port ?? null,
    source: values.source ?? null,
    destination: values.destination ?? null,
    inInterface: values.inInterface ?? null,
    outInterface: values.outInterface ?? null,
    family: values.family ?? 'both',
    comment: values.comment ?? null,
    raw,
    missing: false,
    owner: null,
  };
}

function ufwLineText(line: UfwStatusRule): string {
  return `${line.to}  ${line.action} ${line.direction}  ${line.from}`.replace(/\s+/g, ' ').trim();
}

/** `Anywhere on dic-+` / `22/tcp on eth1` of `ufw status numbered`: the value and the interface. */
function splitUfwInterface(value: string): { value: string; iface: string | null } {
  const match = /^(.*?)\s+on\s+(\S+)$/.exec(value);

  return match ? { value: match[1].trim(), iface: ufwInterfaceName(match[2]) } : { value, iface: null };
}

function ufwNativeRule(line: UfwStatusRule): Omit<NetworkFirewallRuleDto, 'inEffect'> {
  const toSide = splitUfwInterface(line.to.replace(/\s*\(v6\)/, '').trim());
  const fromSide = splitUfwInterface(line.from.replace(/\s*\(v6\)/, '').trim());
  const to = toSide.value;
  const match = /^(\d+(?:[:,]\d+)*)(?:\/(tcp|udp))?/.exec(to);
  const from = fromSide.value;
  const forward = line.direction === 'FWD';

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
    chain: forward ? 'forward' : 'input',
    // ufw prints the incoming interface on the `To` side of input rules, on the `From` side of route rules.
    inInterface: forward ? fromSide.iface : toSide.iface,
    outInterface: forward ? toSide.iface : null,
  });
}

function firewalldNativeRich(id: string, rich: string): Omit<NetworkFirewallRuleDto, 'inEffect'> {
  const action = /\breject\b/.test(rich) ? 'reject' : /\bdrop\b/.test(rich) ? 'deny' : 'allow';
  const port = /port port="([^"]+)"/.exec(rich)?.[1] ?? null;
  const protocol =
    /protocol="(tcp|udp)"/.exec(rich)?.[1] ??
    (/protocol value="(ipv6-)?icmp"/.test(rich) ? 'icmp' : (/protocol value="(gre|esp)"/.exec(rich)?.[1] ?? 'any'));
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
  kind: 'address' | 'route' | 'forwarding' | 'masquerade' | 'bond' | 'vlan';
  spec: Record<string, unknown>;
  /** Owning module (rows created through the module API); null or absent = customer / admin entry. */
  owner?: NetworkRowOwner | null;
}

export function buildInterfaceList(
  state: NetworkHostState,
  entries: readonly ManagedEntryRow[],
): NetworkInterfaceDto[] {
  const managedAddresses = entries.filter((entry) => entry.kind === 'address');
  const decabillLinks = decabillLinkNames(entries);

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
        owner: entry?.owner ?? null,
      };
    });

    return {
      name: iface.name,
      kind: iface.kind ?? (iface.loopback ? 'loopback' : 'other'),
      origin: decabillLinks.has(iface.name) ? 'decabill' : 'system',
      master: iface.master ?? null,
      vlanId: iface.vlanId ?? null,
      parent: iface.parent ?? null,
      owner: resolveNetworkInterfaceOwner(iface.name),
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

/** Names of the bonds and VLANs the Network Manager created (customer / admin entries). */
export function decabillLinkNames(entries: readonly ManagedEntryRow[]): Set<string> {
  return new Set(
    entries
      .filter((entry) => (entry.kind === 'bond' || entry.kind === 'vlan') && !entry.owner)
      .map((entry) => String(entry.spec['name'])),
  );
}

/** Bonds: those of the server (members by `master`) merged with the Decabill entries (also when missing). */
export function buildBondList(state: NetworkHostState, entries: readonly ManagedEntryRow[]): NetworkBondDto[] {
  const bondEntries = entries.filter((entry) => entry.kind === 'bond' && !entry.owner);
  const result: NetworkBondDto[] = [];
  const seen = new Set<string>();

  for (const iface of state.interfaces) {
    if (iface.kind !== 'bond') continue;

    const entry = bondEntries.find((candidate) => candidate.spec['name'] === iface.name);
    const spec = entry?.spec as unknown as NetworkBondSpec | undefined;

    seen.add(iface.name);
    result.push({
      name: iface.name,
      origin: entry ? 'decabill' : 'system',
      entryId: entry?.id ?? null,
      mode: iface.bond?.mode ?? spec?.mode ?? null,
      members: state.interfaces.filter((member) => member.master === iface.name).map((member) => member.name),
      miimon: iface.bond?.miimon ?? spec?.miimon ?? null,
      primary: iface.bond?.primary ?? spec?.primary ?? null,
      lacpRate: spec ? spec.lacpRate : iface.bond?.mode === '802.3ad' ? (iface.bond?.lacpRate ?? null) : null,
      xmitHashPolicy: spec ? spec.xmitHashPolicy : (iface.bond?.xmitHashPolicy ?? null),
      mtu: iface.mtu,
      status: 'present',
      state: iface.state,
    });
  }

  for (const entry of bondEntries) {
    const spec = entry.spec as unknown as NetworkBondSpec;

    if (seen.has(spec.name)) continue;

    result.push({
      name: spec.name,
      origin: 'decabill',
      entryId: entry.id,
      mode: spec.mode,
      members: [...spec.members],
      miimon: spec.miimon,
      primary: spec.primary,
      lacpRate: spec.lacpRate,
      xmitHashPolicy: spec.xmitHashPolicy,
      mtu: spec.mtu,
      status: 'missing',
      state: null,
    });
  }

  return result;
}

/**
 * VLANs: those of the server merged with the Decabill entries. A Decabill VLAN whose parent does not exist (yet), e.g.
 * on an Interconnect tunnel that is still coming up, is `waiting_parent`, not an error; a parent that exists but cannot
 * carry VLANs any more (Layer 3, e.g. a tunnel switched to WireGuard) gives `parent_unsupported`.
 */
export function buildVlanList(state: NetworkHostState, entries: readonly ManagedEntryRow[]): NetworkVlanDto[] {
  const vlanEntries = entries.filter((entry) => entry.kind === 'vlan' && !entry.owner);
  const names = new Set(state.interfaces.map((iface) => iface.name));
  // A parent that turned Layer 3 (e.g. an Interconnect link switched to WireGuard) cannot carry the VLAN.
  const parentKinds = new Map(state.interfaces.map((iface) => [iface.name, iface.kind]));
  const result: NetworkVlanDto[] = [];
  const seen = new Set<string>();

  for (const iface of state.interfaces) {
    if (iface.kind !== 'vlan') continue;

    const entry = vlanEntries.find((candidate) => candidate.spec['name'] === iface.name);

    seen.add(iface.name);
    result.push({
      name: iface.name,
      origin: entry ? 'decabill' : 'system',
      entryId: entry?.id ?? null,
      parent: iface.parent ?? (entry ? String(entry.spec['parent']) : null),
      vlanId: iface.vlanId ?? (entry ? Number(entry.spec['vlanId']) : null),
      mtu: iface.mtu,
      status: 'present',
      state: iface.state,
    });
  }

  for (const entry of vlanEntries) {
    const spec = entry.spec as unknown as NetworkVlanSpec;

    if (seen.has(spec.name)) continue;

    result.push({
      name: spec.name,
      origin: 'decabill',
      entryId: entry.id,
      parent: spec.parent,
      vlanId: spec.vlanId,
      mtu: spec.mtu,
      status: !names.has(spec.parent)
        ? 'waiting_parent'
        : parentKinds.get(spec.parent) && !ETHERNET_INTERFACE_KINDS.includes(parentKinds.get(spec.parent) as never)
          ? 'parent_unsupported'
          : 'missing',
      state: null,
    });
  }

  return result;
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
      // Routes on an interface of another module belong to it; a route added by hand stays removable.
      owner: entry ? (entry.owner ?? null) : route.device ? resolveNetworkInterfaceOwner(route.device) : null,
    };
  });
}

/** Destination of a host route with its prefix length (`ip` drops a /32 or /128 suffix of host routes). */
export function routeDestination(route: Pick<DetectedRoute, 'destination' | 'family'>): string {
  return route.destination.includes('/')
    ? route.destination
    : `${route.destination}/${route.family === 'ipv4' ? 32 : 128}`;
}

/**
 * Module a new route would interfere with: its interface, the interface its gateway is reached through (most specific
 * route) or an existing route to the same destination belongs to another module. null when none does.
 */
export function resolveRouteOwner(spec: NetworkRouteSpec, state: NetworkHostState): NetworkRowOwner | null {
  const ownerOf = (device: string | null | undefined) => (device ? resolveNetworkInterfaceOwner(device) : null);
  const same = state.routes.find((route) => routeDestination(route) === spec.destination && ownerOf(route.device));

  if (same) return ownerOf(same.device);

  if (spec.interface) return ownerOf(spec.interface);

  const gateway = spec.gateway;

  if (!gateway) return null;

  const holder = state.interfaces.find((iface) => iface.addresses.some((address) => address.address === gateway));

  if (holder) return ownerOf(holder.name);

  const via = state.routes
    .filter((route) => route.family === spec.family && route.destination !== 'default')
    .map((route) => ({ device: route.device, cidr: routeDestination(route) }))
    .filter((route) => cidrContainsAddress(route.cidr, gateway))
    .sort((a, b) => Number(b.cidr.split('/')[1]) - Number(a.cidr.split('/')[1]))[0];

  return ownerOf(via?.device);
}

/** Host route that a managed route entry produced (`ip` drops a /32 or /128 suffix of host routes). */
export function routeMatches(spec: NetworkRouteSpec, route: DetectedRoute): boolean {
  return (
    routeDestination(route) === spec.destination &&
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

      return {
        id: entry.id,
        interface: spec.interface,
        source: spec.source,
        family: spec.family,
        owner: entry.owner ?? null,
      };
    });
}

/** Module owning the forwarding of each family (an owned forwarding entry), null when none. */
export function buildForwardingOwners(entries: readonly ManagedEntryRow[]): {
  ipv4: NetworkRowOwner | null;
  ipv6: NetworkRowOwner | null;
} {
  const owner = (family: 'ipv4' | 'ipv6') =>
    entries.find((entry) => entry.kind === 'forwarding' && entry.spec['family'] === family && entry.owner)?.owner ??
    null;

  return { ipv4: owner('ipv4'), ipv6: owner('ipv6') };
}

/** State file content of the managed entries (optionally with one more or one less entry). */
export function collectStateEntries(entries: readonly ManagedEntryRow[]): {
  bonds: NetworkBondSpec[];
  vlans: NetworkVlanSpec[];
  addresses: NetworkAddressSpec[];
  routes: NetworkRouteSpec[];
  forwarding: { ipv4: boolean; ipv6: boolean };
  masquerades: NetworkMasqueradeSpec[];
} {
  return {
    bonds: entries.filter((entry) => entry.kind === 'bond').map((entry) => entry.spec as unknown as NetworkBondSpec),
    vlans: entries.filter((entry) => entry.kind === 'vlan').map((entry) => entry.spec as unknown as NetworkVlanSpec),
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
