import {
  INTERCONNECT_HOST_REF,
  INTERCONNECT_PEER_ROUTE_METRIC,
  INTERCONNECT_TRANSIT_ROUTE_METRIC,
  OSPF_MULTICAST_V4,
} from '../../constants/host/interconnect-desired-state.constants';
import { INTERCONNECT_INTERFACE_WILDCARD } from '../../constants/host/interconnect-host.constants';
import { INTERCONNECT_WIREGUARD_KEEPALIVE_SECONDS } from '../../constants/interconnect-ranges.constants';
import type { DesiredLink, HostDesiredStateInput } from '../../types/interconnect-desired-state.types';
import type {
  HostAddress,
  HostDesiredState,
  HostLinkState,
  HostNetworkUse,
  HostPeeringPolicy,
  HostPolicyNetwork,
  HostPolicyRule,
  HostRoute,
  HostWireguardPeer,
  InterconnectOwnedEntry,
  InterconnectOwnedRule,
} from '../../types/interconnect-host-state.types';
import type { InterconnectWarning } from '../../types/interconnect-warnings.types';
import { linkMtu } from '../interconnect-link-parameters.utils';
import { interconnectWarning } from '../interconnect-warnings.utils';
import { cidrFamily, cidrRange } from '../validation/interconnect-cidr.utils';

import { computeFrrState } from './interconnect-frr-state.utils';
import { externalSubnetFilter, peeringImportFilter } from './interconnect-import-filters.utils';
import {
  collapseCidrs,
  dedupeAddresses,
  formatEndpoint,
  memberAddresses,
  networkCidrs,
  withoutEndpoint,
} from './interconnect-state-addresses.utils';
import { hostNetworkUses, meshInterfaceOpening, resolvePolicyRef } from './interconnect-state-policy.utils';
import {
  externalPrimaryServerId,
  hasDirectLink,
  hasDirectLinkToAll,
  transitMemberIds,
} from './interconnect-state-topology.utils';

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
  const addRoute = (destination: string, iface: string, metric: number): void => {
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
    const staticallyRouted = (cidr: string): boolean => !dynamic || cidrFamily(cidr) === 'ipv6';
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
      const isPrimaryOf = (deviceId: string, link: DesiredLink): boolean => {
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
