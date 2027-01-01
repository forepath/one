import {
  INTERCONNECT_INTERFACE_PREFIX,
  INTERCONNECT_INTERFACE_WILDCARD,
  INTERCONNECT_WIREGUARD_KEEPALIVE_SECONDS,
  type InterconnectMemberKind,
  type InterconnectMemberRole,
  type InterconnectMemberStatus,
  type InterconnectNetworkMode,
  type InterconnectPeeringStatus,
  type InterconnectPolicyDefault,
  type InterconnectPolicyProtocol,
  type InterconnectTransport,
  type InterconnectUnderlay,
} from '../constants/interconnect.constants';

import { linkMtu } from './interconnect-topology.utils';
import {
  cidrContains,
  cidrFamily,
  cidrRange,
  cidrsOverlap,
  type InterconnectPolicyRuleSpec,
} from './interconnect-validation.utils';
import { interconnectWarning, type InterconnectWarning } from './interconnect-warnings.utils';

/**
 * Desired host state of one server (all its memberships): the mesh links with their parameters, overlay addresses,
 * routes, the mesh policy, the FRR input (dynamic mode) and the openings the Network Manager has to own. Pure: computed
 * from database rows only, so the reconciler can diff it against the detected host state.
 */

// ---- input ----

export interface DesiredNetwork {
  id: string;
  ipv4Cidr: string;
  ipv6Cidr: string | null;
  mode: InterconnectNetworkMode;
  defaultPolicy: InterconnectPolicyDefault;
  mtu: number | null;
  asn: number | null;
  ospfArea: string;
  bfd: boolean;
}

export interface DesiredMember {
  id: string;
  networkId: string;
  kind: InterconnectMemberKind;
  role: InterconnectMemberRole;
  itemId: string | null;
  ipv4Address: string;
  ipv6Address: string | null;
  publicKey: string | null;
  status: InterconnectMemberStatus;
}

export interface DesiredLink {
  id: string;
  networkId: string;
  peeringId: string | null;
  memberAId: string;
  memberBId: string;
  transport: InterconnectTransport;
  underlay: InterconnectUnderlay;
  endpointA: string | null;
  endpointB: string | null;
  portA: number | null;
  portB: number | null;
  interfaceName: string;
  vni: number | null;
  greKey: number | null;
  pskEnabled: boolean;
  /** Smallest underlay MTU (from the underlay choice; null: unknown). */
  underlayMtu?: number | null;
}

export interface DesiredSubnet {
  id: string;
  networkId: string;
  memberId: string;
  cidr: string;
  metric: number;
  /** Host interface of a detected subnet (gateways forward between it and the mesh). */
  interface?: string | null;
}

export interface DesiredPolicyRule extends InterconnectPolicyRuleSpec {
  networkId: string;
}

/** What another add-on runs between members of a network (see InterconnectNetworkUseEntity). */
export interface DesiredNetworkUse {
  networkId: string;
  moduleKey: string;
  memberIds: readonly string[];
  ports: readonly { protocol: 'tcp' | 'udp'; portFrom: number; portTo: number }[];
}

export interface DesiredPeering {
  id: string;
  networkAId: string;
  networkBId: string | null;
  gatewayAMemberId: string | null;
  gatewayBMemberId: string | null;
  prefixesA: readonly string[];
  prefixesB: readonly string[];
  linkId: string | null;
  status: InterconnectPeeringStatus;
}

export interface DesiredBgpPeer {
  id: string;
  networkId: string;
  memberId: string;
  peerAddress: string;
  peerAsn: number;
  bfd: boolean;
  passwordSet: boolean;
  description: string;
}

export interface HostDesiredStateInput {
  /** The server (subscription item) the state is computed for. */
  itemId: string;
  /** Networks of the host's memberships and of the peer networks of active peerings. */
  networks: readonly DesiredNetwork[];
  /** Members of those networks (other hosts included). */
  members: readonly DesiredMember[];
  links: readonly DesiredLink[];
  subnets: readonly DesiredSubnet[];
  policyRules: readonly DesiredPolicyRule[];
  networkUses?: readonly DesiredNetworkUse[];
  peerings?: readonly DesiredPeering[];
  bgpPeers?: readonly DesiredBgpPeer[];
  /**
   * Underlay of the host: public addresses, networks of the primary interface and detected private networks (never
   * routed into the mesh, rejected by FRR; imported peering prefixes overlapping them are dropped).
   */
  underlayPrefixes?: readonly string[];
  /** firewalld has no interface wildcard: own one opening per interface instead of `dic-*`. */
  exactInterfaceOpenings?: boolean;
  /** Docker runs on the host (its FORWARD policy drops routed traffic): mesh traffic is accepted in DOCKER-USER. */
  dockerDetected?: boolean;
}

// ---- output ----

export interface HostWireguardPeer {
  publicKey: string;
  /** `address:port` (`[v6]:port`) or null (the peer connects to us). */
  endpoint: string | null;
  allowedIps: string[];
  keepalive: number;
}

export interface HostLinkState {
  linkId: string;
  networkId: string;
  peeringId: string | null;
  /** Local and remote member of the link. */
  memberId: string;
  peerMemberId: string;
  interfaceName: string;
  transport: InterconnectTransport;
  underlay: InterconnectUnderlay;
  mtu: number;
  /** Local UDP port (WireGuard listen port, VXLAN port). */
  listenPort: number | null;
  local: string | null;
  remote: string | null;
  remotePort: number | null;
  vni: number | null;
  greKey: number | null;
  pskEnabled: boolean;
  wireguard: HostWireguardPeer | null;
}

export interface HostAddress {
  interface: string;
  cidr: string;
}

export interface HostRoute {
  destination: string;
  interface: string;
  metric: number;
}

export interface HostPolicyRule {
  action: 'accept' | 'drop';
  protocol: InterconnectPolicyProtocol;
  portFrom: number | null;
  portTo: number | null;
  /** null: any. */
  sources: string[] | null;
  destinations: string[] | null;
  comment: string;
}

/** Ports another add-on uses between members of a network, as far as this host is concerned. */
export interface HostNetworkUse {
  module: string;
  /** IPv4 addresses of the members of the use. */
  members: string[];
  ports: { protocol: 'tcp' | 'udp'; portFrom: number; portTo: number }[];
  /** Mesh interfaces of the network (without those of peerings). */
  interfaces: string[];
  /** The host takes part: the ports are closed for everybody else on all its mesh interfaces. */
  local: boolean;
  /** The host passes on traffic of the network (hub / gateway). */
  forwards: boolean;
}

/** Mesh policy of one network on this host (its `dic-*` interfaces). */
export interface HostPolicyNetwork {
  networkId: string;
  interfaces: string[];
  defaultPolicy: InterconnectPolicyDefault;
  rules: HostPolicyRule[];
  /** Whether the host forwards for this network (hub / gateway / peering gateway). */
  forwards: boolean;
}

/** Peering interface: only `allowedLocal` may be reached from it, only `allowedRemote` through it. */
export interface HostPeeringPolicy {
  peeringId: string;
  interface: string;
  allowedLocal: string[];
  allowedRemote: string[];
}

/** Firewall opening the Network Manager owns for Interconnect (maps onto `NetworkFirewallRuleSpec`). */
export interface InterconnectOwnedRule {
  /** Owner ref (link id, member id or `host`). */
  ref: string;
  chain: 'input' | 'forward';
  action: 'allow';
  protocol: 'udp' | 'gre' | 'any';
  portFrom: number | null;
  portTo: number | null;
  source: string | null;
  family: 'ipv4' | 'ipv6' | 'both';
  inInterface: string | null;
  outInterface: string | null;
  comment: string;
}

export interface InterconnectOwnedEntry {
  ref: string;
  kind: 'forwarding';
  family: 'ipv4' | 'ipv6';
}

export interface HostFrrOspfInterface {
  interface: string;
  cost: number;
}

export interface HostFrrBgpNeighbor {
  id: string;
  address: string;
  asn: number;
  bfd: boolean;
  passwordSet: boolean;
  description: string;
}

export interface HostFrrState {
  networkId: string;
  routerId: string;
  asn: number | null;
  ospfArea: string;
  bfd: boolean;
  ospfInterfaces: HostFrrOspfInterface[];
  /** Subnets this host announces (redistributed with their metric). */
  announced: { cidr: string; metric: number }[];
  /** Overlay networks (aggregated towards BGP neighbors). */
  overlays: string[];
  bgpNeighbors: HostFrrBgpNeighbor[];
  /** Never accepted or announced: default routes and the underlay. */
  rejectPrefixes: string[];
}

export interface HostDesiredState {
  itemId: string;
  memberIds: string[];
  links: HostLinkState[];
  addresses: HostAddress[];
  routes: HostRoute[];
  /** Uses of other add-ons, ahead of peerings and policies. */
  uses: HostNetworkUse[];
  policy: HostPolicyNetwork[];
  peeringPolicy: HostPeeringPolicy[];
  openings: InterconnectOwnedRule[];
  entries: InterconnectOwnedEntry[];
  forwarding: { ipv4: boolean; ipv6: boolean };
  /** Accept mesh traffic in Docker's DOCKER-USER chain (Docker host with at least one link). */
  dockerForward: boolean;
  frr: HostFrrState | null;
  warnings: InterconnectWarning[];
}

/** Owner ref of host-wide openings. */
export const INTERCONNECT_HOST_REF = 'host';

/** Underlay prefixes of a host from its cached summary (public addresses, primary interface, private networks). */
export function hostUnderlayPrefixes(
  summary: {
    publicIpv4: string | null;
    publicIpv6: string | null;
    primaryNetworks?: readonly string[] | null;
    privateNetworks: readonly { cidr: string }[];
  } | null,
): string[] {
  if (!summary) return [];

  return [
    ...(summary.publicIpv4 ? [`${summary.publicIpv4}/32`] : []),
    ...(summary.publicIpv6 ? [`${summary.publicIpv6}/128`] : []),
    ...(summary.primaryNetworks ?? []),
    ...summary.privateNetworks.map((network) => network.cidr),
  ];
}

/**
 * Subnets a server announces without having a route to them outside the mesh (the default route does not count): the
 * other members would send traffic there and the server would drop it or return it to its uplink.
 */
export function unreachableSubnets<T extends { cidr: string }>(
  subnets: readonly T[],
  routes: readonly { destination: string; device: string | null }[],
): T[] {
  const reachable = routes
    .filter((route) => !route.device?.startsWith(INTERCONNECT_INTERFACE_PREFIX))
    .map((route) => cidrRange(route.destination))
    .filter((range) => !!range && range.prefixLength > 0)
    .map((range) => (range as { cidr: string }).cidr);

  return subnets.filter((subnet) => !reachable.some((cidr) => cidrsOverlap(cidr, subnet.cidr)));
}

/** Route metric of the peer host routes; transit routes via hubs start above. */
export const INTERCONNECT_PEER_ROUTE_METRIC = 10;
export const INTERCONNECT_TRANSIT_ROUTE_METRIC = 200;
/** Metric the overlay addresses of linked members are redistributed with (dynamic mode). */
export const INTERCONNECT_ADDRESS_ANNOUNCE_METRIC = 100;

// ---- helpers ----

/**
 * What the uses of its networks mean for one server: `local` when it takes part itself (its ports are open for the
 * other members of the use and closed on every mesh interface), `forwards` when it passes on traffic between them.
 */
function hostNetworkUses(
  uses: readonly DesiredNetworkUse[],
  local: DesiredMember,
  membersById: ReadonlyMap<string, DesiredMember>,
  interfaces: readonly string[],
  forwards: boolean,
): HostNetworkUse[] {
  return uses.flatMap((use) => {
    if (use.networkId !== local.networkId || interfaces.length === 0) return [];

    const takesPart = use.memberIds.includes(local.id);
    // Docker and the like only talk over the IPv4 address: IPv6 stays closed.
    const members = collapseCidrs(
      use.memberIds.flatMap((id) => {
        const member = membersById.get(id);

        return member ? [`${member.ipv4Address}/32`] : [];
      }),
    );

    if (members.length === 0 || (!takesPart && !forwards)) return [];

    return [
      {
        module: use.moduleKey,
        members,
        ports: use.ports.map((port) => ({ ...port })),
        interfaces: [...new Set(interfaces)],
        local: takesPart,
        forwards,
      },
    ];
  });
}

function memberAddresses(member: DesiredMember): string[] {
  return [`${member.ipv4Address}/32`, ...(member.ipv6Address ? [`${member.ipv6Address}/128`] : [])];
}

function networkCidrs(network: DesiredNetwork): string[] {
  return [network.ipv4Cidr, ...(network.ipv6Cidr ? [network.ipv6Cidr] : [])];
}

/** Removes duplicates and ranges contained in another range (nftables interval sets reject overlaps). */
export function collapseCidrs(cidrs: readonly string[]): string[] {
  const normalized = [...new Set(cidrs.map((cidr) => cidrRange(cidr)?.cidr).filter((cidr): cidr is string => !!cidr))];

  return normalized.filter(
    (cidr) => !normalized.some((other) => other !== cidr && cidrContains(other, cidr) && !cidrContains(cidr, other)),
  );
}

function formatEndpoint(address: string | null, port: number | null): string | null {
  if (!address || port === null) return null;

  return address.includes(':') ? `[${address}]:${port}` : `${address}:${port}`;
}

/** OSPFv2 multicast groups (AllSPFRouters, AllDRouters), allowed on dynamic mesh links. */
export const OSPF_MULTICAST_V4 = ['224.0.0.5/32', '224.0.0.6/32'];

/** AllowedIPs never cover the peer's underlay endpoint (traffic to it would loop into the tunnel). */
function withoutEndpoint(
  allowed: readonly string[],
  endpoint: string | null,
  warnings: InterconnectWarning[],
  linkId: string,
) {
  const collapsed = collapseCidrs(allowed);

  if (!endpoint || !cidrRange(endpoint)) return collapsed;

  return collapsed.filter((cidr) => {
    if (!cidrContains(cidr, endpoint)) return true;

    warnings.push(interconnectWarning('INTERCONNECT_ENDPOINT_IN_ALLOWED_IPS', { linkId, cidr }));

    return false;
  });
}

function hasDirectLinkToAll(
  memberId: string,
  network: DesiredNetwork,
  members: readonly DesiredMember[],
  links: readonly DesiredLink[],
): boolean {
  const peers = new Set(
    links
      .filter((link) => link.peeringId === null && link.networkId === network.id)
      .flatMap((link) =>
        link.memberAId === memberId ? [link.memberBId] : link.memberBId === memberId ? [link.memberAId] : [],
      ),
  );

  return members
    .filter((member) => member.networkId === network.id && member.id !== memberId && member.status !== 'leaving')
    .every((member) => peers.has(member.id));
}

function resolvePolicyRef(
  kind: InterconnectPolicyRuleSpec['sourceKind'],
  ref: string | null,
  membersById: ReadonlyMap<string, DesiredMember>,
  subnetsById: ReadonlyMap<string, DesiredSubnet>,
): string[] | null | 'unresolved' {
  switch (kind) {
    case 'any':
      return null;

    case 'member': {
      const member = ref ? membersById.get(ref) : undefined;

      return member ? memberAddresses(member) : 'unresolved';
    }

    case 'subnet': {
      const subnet = ref ? subnetsById.get(ref) : undefined;

      return subnet ? [subnet.cidr] : 'unresolved';
    }

    default:
      return ref ? [ref] : 'unresolved';
  }
}

// ---- computation ----

/** Desired state of one server across all its memberships (see {@link HostDesiredState}). */
export function computeHostDesiredState(input: HostDesiredStateInput): HostDesiredState {
  const warnings: InterconnectWarning[] = [];
  const networksById = new Map(input.networks.map((network) => [network.id, network]));
  const membersById = new Map(input.members.map((member) => [member.id, member]));
  const subnetsById = new Map(input.subnets.map((subnet) => [subnet.id, subnet]));
  const localMembers = input.members.filter(
    (member) => member.itemId === input.itemId && member.kind === 'server' && member.status !== 'leaving',
  );
  const localIds = new Set(localMembers.map((member) => member.id));
  const peerings = (input.peerings ?? []).filter((peering) => peering.status === 'active');
  const peeringsById = new Map(peerings.map((peering) => [peering.id, peering]));
  const links: HostLinkState[] = [];
  const addresses: HostAddress[] = [];
  const routes = new Map<string, HostRoute>();
  const openings: InterconnectOwnedRule[] = [];
  const entries: InterconnectOwnedEntry[] = [];
  const policy: HostPolicyNetwork[] = [];
  const uses: HostNetworkUse[] = [];
  const peeringPolicy: HostPeeringPolicy[] = [];
  const forwarding = { ipv4: false, ipv6: false };
  const addRoute = (destination: string, iface: string, metric: number) => {
    const key = `${destination} ${iface}`;
    const existing = routes.get(key);

    if (!existing || existing.metric > metric) routes.set(key, { destination, interface: iface, metric });
  };
  const importFilter = peeringImportFilter(input, localMembers, warnings);
  const deviceSubnetFilter = externalSubnetFilter(input, localMembers, membersById, warnings);
  /** Subnets announced into a network, including the peering prefixes the network's gateways import. */
  const announcedIn = (networkId: string): { memberId: string; cidr: string; metric: number }[] => [
    ...input.subnets
      .filter((subnet) => subnet.networkId === networkId && deviceSubnetFilter(subnet))
      .map((subnet) => ({ memberId: subnet.memberId, cidr: subnet.cidr, metric: subnet.metric })),
    ...peerings.flatMap((peering) => {
      if (peering.networkAId === networkId && peering.gatewayAMemberId) {
        return importFilter(peering.id, peering.prefixesB).map((cidr) => ({
          memberId: peering.gatewayAMemberId as string,
          cidr,
          metric: 100,
        }));
      }

      if (peering.networkBId === networkId && peering.gatewayBMemberId) {
        return importFilter(peering.id, peering.prefixesA).map((cidr) => ({
          memberId: peering.gatewayBMemberId as string,
          cidr,
          metric: 100,
        }));
      }

      return [];
    }),
  ];

  for (const local of localMembers) {
    const network = networksById.get(local.networkId);

    if (!network) {
      warnings.push(interconnectWarning('INTERCONNECT_NETWORK_MISSING', { memberId: local.id }));
      continue;
    }

    const dynamic = network.mode === 'dynamic';
    /** OSPF routes IPv4 only: IPv6 keeps its static routes in dynamic networks. */
    const staticallyRouted = (cidr: string) => !dynamic || cidrFamily(cidr) === 'ipv6';
    const ownLinks = input.links.filter((link) => link.memberAId === local.id || link.memberBId === local.id);
    const meshLinks = ownLinks.filter((link) => link.peeringId === null);
    const transitIds = transitMemberIds(network.id, input.members);
    const hubLinks = meshLinks.filter((link) =>
      transitIds.has(link.memberAId === local.id ? link.memberBId : link.memberAId),
    );
    const usesTransit = !hasDirectLinkToAll(local.id, network, input.members, input.links);
    const announced = announcedIn(network.id);
    const forwards =
      local.role === 'hub' ||
      local.role === 'gateway' ||
      peerings.some((peering) => peering.gatewayAMemberId === local.id || peering.gatewayBMemberId === local.id);
    const interfaces: string[] = [];
    const ownInterfaces: string[] = [];

    for (const link of ownLinks) {
      const isA = link.memberAId === local.id;
      const peer = membersById.get(isA ? link.memberBId : link.memberAId);

      if (!peer) {
        warnings.push(interconnectWarning('INTERCONNECT_PEER_MISSING', { linkId: link.id }));
        continue;
      }

      if (peer.status === 'leaving') continue;

      const peering = link.peeringId ? peeringsById.get(link.peeringId) : undefined;

      if (link.peeringId && !peering) continue;

      const local_ = isA ? link.endpointA : link.endpointB;
      const remote = isA ? link.endpointB : link.endpointA;
      const listenPort = isA ? link.portA : link.portB;
      const remotePort = isA ? link.portB : link.portA;
      const family = (remote && cidrFamily(remote)) || (local_ && cidrFamily(local_)) || 'ipv4';
      const mtu = linkMtu(link.transport, { networkMtu: network.mtu, underlayMtu: link.underlayMtu, family });
      // What is reached through this link (the other side of a peering: only what passes the import filter).
      const imported = peering
        ? importFilter(peering.id, peering.networkAId === network.id ? peering.prefixesB : peering.prefixesA)
        : [];
      let allowed: string[] = peering ? importFilter(peering.id, memberAddresses(peer)) : memberAddresses(peer);

      if (peering) {
        allowed.push(...imported);
      } else if (dynamic) {
        // OSPF hellos go to AllSPFRouters / AllDRouters: WireGuard drops traffic to destinations outside AllowedIPs
        // ("Required key not available"). One peer per interface, so these never overlap.
        allowed.push(...networkCidrs(network), ...announced.map((subnet) => subnet.cidr), ...OSPF_MULTICAST_V4);
      } else {
        allowed.push(...announced.filter((subnet) => subnet.memberId === peer.id).map((subnet) => subnet.cidr));

        if (usesTransit && transitIds.has(peer.id)) {
          allowed.push(
            ...networkCidrs(network),
            ...announced
              .filter((subnet) => subnet.memberId !== local.id && !hasDirectLink(local.id, subnet.memberId, meshLinks))
              .map((subnet) => subnet.cidr),
          );
        }
      }

      allowed = withoutEndpoint(allowed, remote, warnings, link.id);

      let wireguard: HostWireguardPeer | null = null;

      if (link.transport === 'wireguard') {
        if (!peer.publicKey) {
          warnings.push(interconnectWarning('INTERCONNECT_PEER_KEY_UNKNOWN', { linkId: link.id }));
          continue;
        }

        wireguard = {
          publicKey: peer.publicKey,
          endpoint: formatEndpoint(remote, remotePort),
          allowedIps: allowed,
          keepalive: INTERCONNECT_WIREGUARD_KEEPALIVE_SECONDS,
        };
      } else if (!local_ || !remote) {
        warnings.push(
          interconnectWarning('INTERCONNECT_UNDERLAY_ENDPOINTS_MISSING', {
            linkId: link.id,
            transport: link.transport,
          }),
        );
        continue;
      }

      links.push({
        linkId: link.id,
        networkId: network.id,
        peeringId: link.peeringId,
        memberId: local.id,
        peerMemberId: peer.id,
        interfaceName: link.interfaceName,
        transport: link.transport,
        underlay: link.underlay,
        mtu,
        listenPort,
        local: local_,
        remote,
        remotePort,
        vni: link.vni,
        greKey: link.greKey,
        pskEnabled: link.pskEnabled && link.transport === 'wireguard',
        wireguard,
      });
      interfaces.push(link.interfaceName);

      if (!link.peeringId) ownInterfaces.push(link.interfaceName);

      for (const address of memberAddresses(local)) {
        addresses.push({ interface: link.interfaceName, cidr: address });
      }

      // Peer host routes always exist (OSPF in dynamic mode runs over them).
      for (const address of peering ? importFilter(peering.id, memberAddresses(peer)) : memberAddresses(peer)) {
        addRoute(address, link.interfaceName, INTERCONNECT_PEER_ROUTE_METRIC);
      }

      if (peering) {
        for (const prefix of collapseCidrs(imported)) {
          addRoute(prefix, link.interfaceName, 100);
        }

        peeringPolicy.push({
          peeringId: peering.id,
          interface: link.interfaceName,
          allowedLocal: collapseCidrs([
            ...memberAddresses(local),
            ...(peering.networkAId === network.id ? peering.prefixesA : peering.prefixesB),
          ]),
          allowedRemote: collapseCidrs(allowed),
        });
      } else {
        // External devices do not speak OSPF: their subnets are static routes on the linked servers in both modes.
        for (const subnet of announced.filter((entry) => entry.memberId === peer.id)) {
          if (!staticallyRouted(subnet.cidr) && peer.kind !== 'external') continue;

          addRoute(subnet.cidr, link.interfaceName, subnet.metric);
        }
      }

      // Firewall openings of the underlay (input from the peer endpoint only).
      const source = remote && cidrRange(remote) ? (cidrRange(remote)?.cidr ?? null) : null;
      const sourceFamily = source ? (cidrFamily(source) ?? 'both') : 'both';

      if ((link.transport === 'wireguard' || link.transport === 'vxlan') && listenPort !== null) {
        openings.push({
          ref: link.id,
          chain: 'input',
          action: 'allow',
          protocol: 'udp',
          portFrom: listenPort,
          portTo: listenPort,
          source,
          family: sourceFamily,
          inInterface: null,
          outInterface: null,
          comment: `Interconnect ${link.interfaceName}`,
        });
      }

      if (link.transport === 'gre' || link.transport === 'gretap') {
        openings.push({
          ref: link.id,
          chain: 'input',
          action: 'allow',
          protocol: 'gre',
          portFrom: null,
          portTo: null,
          source,
          family: sourceFamily,
          inInterface: null,
          outInterface: null,
          comment: `Interconnect ${link.interfaceName}`,
        });
      }

      if (input.exactInterfaceOpenings) {
        openings.push(meshInterfaceOpening(link.id, 'input', link.interfaceName, null));
      }
    }

    // Spokes (and gateways without a link to every member) reach the rest through their hubs.
    if (usesTransit) {
      const isPrimaryOf = (deviceId: string, link: DesiredLink) => {
        const primary = externalPrimaryServerId(deviceId, input.members, input.links);

        return primary !== null && primary === (link.memberAId === local.id ? link.memberBId : link.memberAId);
      };

      hubLinks.forEach((link, index) => {
        if (!interfaces.includes(link.interfaceName)) return;

        for (const cidr of networkCidrs(network).filter(staticallyRouted)) {
          addRoute(cidr, link.interfaceName, INTERCONNECT_TRANSIT_ROUTE_METRIC + index);
        }

        for (const subnet of announced) {
          if (subnet.memberId === local.id || hasDirectLink(local.id, subnet.memberId, meshLinks)) continue;

          if (!staticallyRouted(subnet.cidr)) continue;

          // The transit server the device accepts forwarded traffic from comes first (see externalPrimaryServerId).
          const behindDevice = membersById.get(subnet.memberId)?.kind === 'external';
          const preferred = behindDevice && isPrimaryOf(subnet.memberId, link);

          addRoute(
            subnet.cidr,
            link.interfaceName,
            INTERCONNECT_TRANSIT_ROUTE_METRIC + subnet.metric + (preferred ? 0 : behindDevice ? index + 1 : index),
          );
        }

        if (hubLinks.length < 2) return;

        for (const device of input.members) {
          if (device.networkId !== network.id || device.kind !== 'external' || device.status === 'leaving') continue;

          if (!isPrimaryOf(device.id, link)) continue;

          for (const address of memberAddresses(device).filter(staticallyRouted)) {
            addRoute(address, link.interfaceName, INTERCONNECT_TRANSIT_ROUTE_METRIC);
          }
        }
      });
    }

    if (forwards && interfaces.length > 0) {
      forwarding.ipv4 = true;

      if (network.ipv6Cidr) forwarding.ipv6 = true;

      if (input.exactInterfaceOpenings) {
        for (const iface of interfaces) {
          openings.push(meshInterfaceOpening(local.id, 'forward', iface, null));
        }
      } else {
        openings.push(
          meshInterfaceOpening(local.id, 'forward', INTERCONNECT_INTERFACE_WILDCARD, INTERCONNECT_INTERFACE_WILDCARD),
        );
      }

      const subnetInterfaces = [
        ...new Set(
          input.subnets
            .filter((subnet) => subnet.memberId === local.id && subnet.interface)
            .map((subnet) => subnet.interface as string),
        ),
      ];

      for (const iface of subnetInterfaces) {
        openings.push(meshInterfaceOpening(local.id, 'forward', INTERCONNECT_INTERFACE_WILDCARD, iface));
        openings.push(meshInterfaceOpening(local.id, 'forward', iface, INTERCONNECT_INTERFACE_WILDCARD));
      }
    }

    uses.push(...hostNetworkUses(input.networkUses ?? [], local, membersById, ownInterfaces, forwards));

    if (interfaces.length > 0) {
      policy.push({
        networkId: network.id,
        interfaces: [...new Set(interfaces)],
        defaultPolicy: network.defaultPolicy,
        rules: [
          ...input.policyRules
            .filter((rule) => rule.networkId === network.id)
            .flatMap((rule): HostPolicyRule[] => {
              const sources = resolvePolicyRef(rule.sourceKind, rule.sourceRef, membersById, subnetsById);
              const destinations = resolvePolicyRef(
                rule.destinationKind,
                rule.destinationRef,
                membersById,
                subnetsById,
              );

              // A rule whose member / subnet is gone never matches.
              if (sources === 'unresolved' || destinations === 'unresolved') return [];

              return [
                {
                  action: rule.action === 'allow' ? 'accept' : 'drop',
                  protocol: rule.protocol,
                  portFrom: rule.portFrom,
                  portTo: rule.portTo,
                  sources: sources ? collapseCidrs(sources) : null,
                  destinations: destinations ? collapseCidrs(destinations) : null,
                  comment: rule.comment,
                },
              ];
            }),
        ],
        forwards,
      });
    }
  }

  if (links.length > 0 && !input.exactInterfaceOpenings) {
    openings.push(meshInterfaceOpening(INTERCONNECT_HOST_REF, 'input', INTERCONNECT_INTERFACE_WILDCARD, null));
  }

  if (forwarding.ipv4) entries.push({ ref: INTERCONNECT_HOST_REF, kind: 'forwarding', family: 'ipv4' });

  if (forwarding.ipv6) entries.push({ ref: INTERCONNECT_HOST_REF, kind: 'forwarding', family: 'ipv6' });

  return {
    itemId: input.itemId,
    memberIds: [...localIds],
    links,
    addresses: dedupeAddresses(addresses),
    routes: [...routes.values()].sort((a, b) =>
      a.destination === b.destination ? a.metric - b.metric : a.destination < b.destination ? -1 : 1,
    ),
    uses,
    policy,
    peeringPolicy,
    openings,
    entries,
    forwarding,
    dockerForward: !!input.dockerDetected && links.length > 0,
    frr: computeFrrState(input, localMembers, links, announcedIn, warnings),
    warnings,
  };
}

/**
 * Import filter of peering prefixes on one host: a prefix the other customer shares is dropped (warning
 * `INTERCONNECT_PEERING_PREFIX_REJECTED`) when it overlaps what this host must keep reaching outside the mesh or what
 * its own networks route: the host's underlay (public addresses, primary interface networks, detected private
 * networks), the local underlay endpoints of its links, the overlays of its own networks and the subnets announced in
 * them. Applies to AllowedIPs, routes, the peering policy and the prefixes redistributed into OSPF / BGP.
 */
function peeringImportFilter(
  input: HostDesiredStateInput,
  localMembers: readonly DesiredMember[],
  warnings: InterconnectWarning[],
): (peeringId: string, prefixes: readonly string[]) => string[] {
  const localIds = new Set(localMembers.map((member) => member.id));
  const localNetworkIds = new Set(localMembers.map((member) => member.networkId));
  const protectedPrefixes = [
    ...(input.underlayPrefixes ?? []),
    ...input.links.flatMap((link) =>
      localIds.has(link.memberAId) ? [link.endpointA] : localIds.has(link.memberBId) ? [link.endpointB] : [],
    ),
    ...input.networks.filter((network) => localNetworkIds.has(network.id)).flatMap(networkCidrs),
    ...input.subnets.filter((subnet) => localNetworkIds.has(subnet.networkId)).map((subnet) => subnet.cidr),
  ].filter((cidr): cidr is string => !!cidr && !!cidrRange(cidr));
  const reported = new Set<string>();

  return (peeringId, prefixes) =>
    prefixes.filter((cidr) => {
      const conflict = protectedPrefixes.find((entry) => cidrsOverlap(entry, cidr));

      if (!conflict) return true;

      const key = `${peeringId} ${cidr}`;

      if (!reported.has(key)) {
        reported.add(key);
        warnings.push(interconnectWarning('INTERCONNECT_PEERING_PREFIX_REJECTED', { peeringId, cidr, conflict }));
      }

      return false;
    });
}

/**
 * Guard for subnets behind external devices on one host: a subnet that overlaps what this host must keep reaching
 * outside the mesh (its underlay and the endpoints of its links) is not routed there (warning
 * `INTERCONNECT_SUBNET_REJECTED`). The API refuses such subnets, but servers may join or get networks later.
 */
function externalSubnetFilter(
  input: HostDesiredStateInput,
  localMembers: readonly DesiredMember[],
  membersById: ReadonlyMap<string, DesiredMember>,
  warnings: InterconnectWarning[],
): (subnet: DesiredSubnet) => boolean {
  const localIds = new Set(localMembers.map((member) => member.id));
  const protectedPrefixes = [
    ...(input.underlayPrefixes ?? []),
    ...input.links
      .filter((link) => localIds.has(link.memberAId) || localIds.has(link.memberBId))
      .flatMap((link) => [link.endpointA, link.endpointB]),
  ].filter((cidr): cidr is string => !!cidr && !!cidrRange(cidr));
  const reported = new Set<string>();

  return (subnet) => {
    if (membersById.get(subnet.memberId)?.kind !== 'external') return true;

    const conflict = protectedPrefixes.find((entry) => cidrsOverlap(entry, subnet.cidr));

    if (!conflict) return true;

    if (!reported.has(subnet.id)) {
      reported.add(subnet.id);
      warnings.push(
        interconnectWarning('INTERCONNECT_SUBNET_REJECTED', { subnetId: subnet.id, cidr: subnet.cidr, conflict }),
      );
    }

    return false;
  };
}

/**
 * The server an external device sends to and accepts forwarded traffic from. WireGuard allows a source address for one
 * peer only, so with several hubs / gateways exactly one carries the network ranges: the first linked transit server,
 * else the first linked one. Used by the device configuration and by the routes of the servers, so both always agree.
 */
export function externalPrimaryServerId(
  deviceId: string,
  members: readonly DesiredMember[],
  links: readonly DesiredLink[],
): string | null {
  const device = members.find((member) => member.id === deviceId);

  if (!device) return null;

  const transitIds = transitMemberIds(device.networkId, members);
  const servers = links
    .filter((link) => link.peeringId === null && (link.memberAId === deviceId || link.memberBId === deviceId))
    .map((link) => members.find((m) => m.id === (link.memberAId === deviceId ? link.memberBId : link.memberAId)))
    .filter((member): member is DesiredMember => !!member?.publicKey && member.status !== 'leaving');

  return (servers.find((server) => transitIds.has(server.id)) ?? servers[0])?.id ?? null;
}

/**
 * Members other members route through when they have no direct link: the hubs, or the gateways when the network has
 * no hub (external members only link to hubs and gateways).
 */
export function transitMemberIds(networkId: string, members: readonly DesiredMember[]): Set<string> {
  const servers = members.filter(
    (member) => member.networkId === networkId && member.kind === 'server' && member.status !== 'leaving',
  );
  const hubs = servers.filter((member) => member.role === 'hub');

  return new Set((hubs.length > 0 ? hubs : servers.filter((member) => member.role === 'gateway')).map((m) => m.id));
}

function hasDirectLink(localId: string, memberId: string, links: readonly DesiredLink[]): boolean {
  return links.some(
    (link) =>
      (link.memberAId === localId && link.memberBId === memberId) ||
      (link.memberBId === localId && link.memberAId === memberId),
  );
}

function meshInterfaceOpening(
  ref: string,
  chain: 'input' | 'forward',
  inInterface: string,
  outInterface: string | null,
): InterconnectOwnedRule {
  return {
    ref,
    chain,
    action: 'allow',
    protocol: 'any',
    portFrom: null,
    portTo: null,
    source: null,
    family: 'both',
    inInterface,
    outInterface,
    comment: 'Interconnect mesh',
  };
}

function dedupeAddresses(addresses: readonly HostAddress[]): HostAddress[] {
  const seen = new Set<string>();

  return addresses.filter((address) => {
    const key = `${address.interface} ${address.cidr}`;

    if (seen.has(key)) return false;

    seen.add(key);

    return true;
  });
}

/** FRR input of the host's dynamic membership (one per host; further dynamic memberships are reported). */
function computeFrrState(
  input: HostDesiredStateInput,
  localMembers: readonly DesiredMember[],
  links: readonly HostLinkState[],
  announcedIn: (networkId: string) => { memberId: string; cidr: string; metric: number }[],
  warnings: InterconnectWarning[],
): HostFrrState | null {
  const dynamicMembers = localMembers.filter(
    (member) => input.networks.find((network) => network.id === member.networkId)?.mode === 'dynamic',
  );

  if (dynamicMembers.length === 0) return null;

  if (dynamicMembers.length > 1) {
    warnings.push(interconnectWarning('INTERCONNECT_MULTIPLE_DYNAMIC_NETWORKS'));
  }

  const local = dynamicMembers[0];
  const network = input.networks.find((entry) => entry.id === local.networkId) as DesiredNetwork;
  const bgpNeighbors =
    local.role === 'gateway'
      ? (input.bgpPeers ?? [])
          .filter((peer) => peer.memberId === local.id)
          .map((peer) => ({
            id: peer.id,
            address: peer.peerAddress,
            asn: peer.peerAsn,
            bfd: peer.bfd,
            passwordSet: peer.passwordSet,
            description: peer.description,
          }))
      : [];
  // External devices this host announces for: exactly one server does (the one they accept forwarded traffic from).
  const devices = input.members.filter(
    (member) =>
      member.networkId === network.id &&
      member.kind === 'external' &&
      member.status !== 'leaving' &&
      !!member.publicKey &&
      externalPrimaryServerId(member.id, input.members, input.links) === local.id,
  );
  const linkedServers = transitMemberIds(network.id, input.members).has(local.id)
    ? input.members.filter(
        (member) =>
          member.networkId === network.id &&
          member.kind === 'server' &&
          links.some(
            (link) => link.peeringId === null && link.memberId === local.id && link.peerMemberId === member.id,
          ),
      )
    : [];

  return {
    networkId: network.id,
    routerId: local.ipv4Address,
    asn: network.asn,
    ospfArea: network.ospfArea,
    bfd: network.bfd,
    ospfInterfaces: links
      .filter((link) => link.networkId === network.id && link.peeringId === null && link.memberId === local.id)
      .map((link) => ({ interface: link.interfaceName, cost: link.underlay === 'private' ? 10 : 100 })),
    announced: collapseAnnounced([
      ...announcedIn(network.id).filter(
        (subnet) => subnet.memberId === local.id || devices.some((device) => device.id === subnet.memberId),
      ),
      // FRR neither advertises nor redistributes the /32 of an OSPF interface, so no server can announce its own address:
      // the transit servers do it for the members linked to them (else spokes and gateways behind a hub would not find
      // each other). Devices are announced like their subnets, by one server only.
      ...[...linkedServers, ...devices].map((member) => ({
        cidr: `${member.ipv4Address}/32`,
        metric: INTERCONNECT_ADDRESS_ANNOUNCE_METRIC,
      })),
    ]),
    overlays: networkCidrs(network),
    bgpNeighbors,
    rejectPrefixes: [
      ...new Set(
        ['0.0.0.0/0', '::/0', ...(input.underlayPrefixes ?? [])]
          .map((cidr) => cidrRange(cidr)?.cidr)
          .filter((cidr): cidr is string => !!cidr),
      ),
    ],
  };
}

function collapseAnnounced(subnets: readonly { cidr: string; metric: number }[]): { cidr: string; metric: number }[] {
  const byCidr = new Map<string, number>();

  for (const subnet of subnets) {
    const cidr = cidrRange(subnet.cidr)?.cidr;

    if (!cidr) continue;

    byCidr.set(cidr, Math.min(byCidr.get(cidr) ?? Number.MAX_SAFE_INTEGER, subnet.metric));
  }

  return [...byCidr.entries()].map(([cidr, metric]) => ({ cidr, metric }));
}

// ---- external members ----

export interface ExternalPeerConfig {
  /** Addresses of the external device's interface (`/32`, `/128`). */
  addresses: string[];
  mtu: number;
  peers: {
    memberId: string;
    linkId: string;
    publicKey: string;
    /** `address:port` of the server end. */
    endpoint: string | null;
    allowedIps: string[];
    pskEnabled: boolean;
    keepalive: number;
  }[];
  warnings: InterconnectWarning[];
}

/**
 * Configuration parts of an external member (wg-quick, assembled in the browser with the private key inserted
 * client-side). One interface with one peer per hub / gateway: AllowedIPs must not repeat between peers, so the
 * network ranges and the announced subnets go to one peer ({@link externalPrimaryServerId}); the others carry their own
 * addresses and the subnets they announce themselves. Subnets behind the device itself never go into the tunnel.
 */
export function computeExternalPeerConfig(input: {
  memberId: string;
  networks: readonly DesiredNetwork[];
  members: readonly DesiredMember[];
  links: readonly DesiredLink[];
  subnets: readonly DesiredSubnet[];
}): ExternalPeerConfig | null {
  const member = input.members.find((entry) => entry.id === input.memberId && entry.kind === 'external');
  const network = member ? input.networks.find((entry) => entry.id === member.networkId) : undefined;

  if (!member || !network) return null;

  const warnings: InterconnectWarning[] = [];
  const peers: ExternalPeerConfig['peers'] = [];
  const primaryId = externalPrimaryServerId(member.id, input.members, input.links);
  const networkSubnets = input.subnets.filter((subnet) => subnet.networkId === network.id);
  const ownSubnets = networkSubnets.filter((subnet) => subnet.memberId === member.id);
  const linkedServerIds = new Set(
    input.links
      .filter((link) => link.peeringId === null && (link.memberAId === member.id || link.memberBId === member.id))
      .map((link) => (link.memberAId === member.id ? link.memberBId : link.memberAId))
      .filter((id) => input.members.some((entry) => entry.id === id && entry.publicKey && entry.status !== 'leaving')),
  );
  // Each subnet through one peer: the first linked server announcing it, else the primary one.
  const subnetPeers = new Map<string, string | null>();

  for (const subnet of networkSubnets) {
    if (ownSubnets.some((own) => cidrContains(own.cidr, subnet.cidr))) continue;

    if (linkedServerIds.has(subnet.memberId)) {
      if (!subnetPeers.get(subnet.cidr)) subnetPeers.set(subnet.cidr, subnet.memberId);
    } else if (!subnetPeers.has(subnet.cidr)) {
      subnetPeers.set(subnet.cidr, null);
    }
  }

  for (const link of input.links.filter(
    (entry) => entry.peeringId === null && (entry.memberAId === member.id || entry.memberBId === member.id),
  )) {
    const isA = link.memberAId === member.id;
    const server = input.members.find((entry) => entry.id === (isA ? link.memberBId : link.memberAId));

    if (!server || server.status === 'leaving') continue;

    if (!server.publicKey) {
      warnings.push(interconnectWarning('INTERCONNECT_SERVER_KEY_UNKNOWN', { linkId: link.id }));
      continue;
    }

    const endpointAddress = isA ? link.endpointB : link.endpointA;
    const endpointPort = isA ? link.portB : link.portA;
    const allowed = [
      ...memberAddresses(server),
      ...(server.id === primaryId ? networkCidrs(network) : []),
      ...[...subnetPeers].filter(([, peerId]) => (peerId ?? primaryId) === server.id).map(([cidr]) => cidr),
    ];

    peers.push({
      memberId: server.id,
      linkId: link.id,
      publicKey: server.publicKey,
      endpoint: formatEndpoint(endpointAddress, endpointPort),
      allowedIps: withoutEndpoint(allowed, endpointAddress, warnings, link.id),
      pskEnabled: link.pskEnabled,
      keepalive: INTERCONNECT_WIREGUARD_KEEPALIVE_SECONDS,
    });
  }

  return {
    addresses: memberAddresses(member),
    mtu: linkMtu('wireguard', { networkMtu: network.mtu }),
    peers,
    warnings,
  };
}
