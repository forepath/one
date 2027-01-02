import { isIP } from 'node:net';

import type { NetworkHostState } from '@decabill/network-manager-api';

import { NO_INTERFACE_OWNER } from '../../constants/network-owners.constants';
import type { FindInterfaceOwner } from '../../types/network-overview.types';
import { parseNftDecabillRuleIds } from '../firewall/nftables.utils';

import {
  parseFirewallBackends,
  parseFirewalldListAll,
  parseUfwAdded,
  parseUfwDefaultIncoming,
  parseUfwNumbered,
  resolveActiveFirewallBackend,
  resolveDefaultFirewallBackend,
} from './detect-firewall.utils';
import {
  parseForwarding,
  parseNetworkStack,
  parsePendingMarkers,
  parseSshPorts,
  parseSsListening,
  splitDetectSections,
} from './detect-host.utils';
import { mergeLinkDetails, parseIpAddrJson, parseIpLinkJson } from './detect-links.utils';
import { parseIpRouteJson, parseIpRuleJson, resolvePrimaryInterface } from './detect-routes.utils';
import { classifyPrivateNetworks } from './private-networks.utils';

export function parseNetworkHostState(
  stdout: string,
  findOwner: FindInterfaceOwner = NO_INTERFACE_OWNER,
): NetworkHostState {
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
      isOwnedInterface: (name) => !!findOwner(name),
    }),
  };
}

/** Host state with the private networks re-classified including the provider's private IP. */
export function withProviderPrivateIp(
  state: NetworkHostState,
  providerPrivateIp: string | null,
  findOwner: FindInterfaceOwner = NO_INTERFACE_OWNER,
): NetworkHostState {
  if (!providerPrivateIp) return state;

  return {
    ...state,
    privateNetworks: classifyPrivateNetworks({
      interfaces: state.interfaces,
      routes: state.routes,
      primaryInterface: state.primaryInterface,
      providerPrivateIp,
      isOwnedInterface: (name) => !!findOwner(name),
    }),
  };
}

/** Provider private IP of the item snapshot (literal address only), if other servers can share its network. */
export function providerPrivateIp(item: { serverInfoSnapshot?: Record<string, unknown> | null }): string | null {
  if (item.serverInfoSnapshot?.['isPrivateNetworkIsolated'] === true) return null;

  const value = item.serverInfoSnapshot?.['privateIp'];

  return typeof value === 'string' && isIP(value.trim()) !== 0 ? value.trim() : null;
}
