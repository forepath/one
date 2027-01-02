import { isIP } from 'node:net';

import type {
  DetectedAddress,
  DetectedInterface,
  DetectedLink,
  NetworkInterfaceKind,
} from '@decabill/network-manager-api';

import { asNumber, asRecord, asString, parseJsonArray } from './detect-json.utils';

const KNOWN_LINK_KINDS = new Set<string>([
  'bond',
  'vlan',
  'bridge',
  'dummy',
  'veth',
  'macvlan',
  'wireguard',
  'vxlan',
  'gretap',
  'ip6gretap',
  'gre',
  'ip6gre',
  'ipip',
  'sit',
  'tun',
]);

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

/** `ip -j -d link show`: kind, master, VLAN id / parent and bond options per interface. */
export function parseIpLinkJson(raw: string | undefined): DetectedLink[] {
  return parseJsonArray(raw)
    .map((row): DetectedLink | null => {
      const name = asString(row['ifname']);

      if (!name) return null;

      const flags = Array.isArray(row['flags']) ? (row['flags'] as unknown[]).map(String) : [];
      const linkInfo = asRecord(row['linkinfo']);
      const infoKind = asString(linkInfo?.['info_kind']);
      const infoData = asRecord(linkInfo?.['info_data']);
      const linkType = asString(row['link_type']);
      let kind: NetworkInterfaceKind;

      if (flags.includes('LOOPBACK') || linkType === 'loopback') {
        kind = 'loopback';
      } else if (infoKind === 'tun') {
        kind = asString(infoData?.['type']) === 'tap' ? 'tap' : 'tun';
      } else if (infoKind && KNOWN_LINK_KINDS.has(infoKind)) {
        kind = infoKind as NetworkInterfaceKind;
      } else if (!infoKind && (linkType === 'ether' || linkType === null)) {
        kind = 'physical';
      } else {
        kind = 'other';
      }

      const parentRaw = asString(row['link']);

      return {
        name,
        kind,
        master: asString(row['master']),
        parent: kind === 'vlan' && parentRaw ? parentRaw : null,
        vlanId: kind === 'vlan' ? asNumber(infoData?.['id']) : null,
        bond:
          kind === 'bond'
            ? {
                mode: asString(infoData?.['mode']),
                miimon: asNumber(infoData?.['miimon']),
                primary: asString(infoData?.['primary']),
                lacpRate: asString(infoData?.['ad_lacp_rate']),
                xmitHashPolicy: asString(infoData?.['xmit_hash_policy']),
              }
            : null,
      };
    })
    .filter((entry): entry is DetectedLink => !!entry);
}

/** Kind of a detected interface (`physical` when the link details are unknown). */
export function interfaceKind(iface: Pick<DetectedInterface, 'kind' | 'loopback'>): NetworkInterfaceKind {
  return iface.kind ?? (iface.loopback ? 'loopback' : 'physical');
}

/** Interfaces with their link details merged in (kind, master, VLAN id / parent, bond options). */
export function mergeLinkDetails(
  interfaces: readonly DetectedInterface[],
  links: readonly DetectedLink[],
): DetectedInterface[] {
  if (links.length === 0) return [...interfaces];

  const byName = new Map(links.map((link) => [link.name, link]));

  return interfaces.map((iface) => {
    const link = byName.get(iface.name);

    if (!link) return iface;

    return {
      ...iface,
      kind: link.kind,
      master: link.master,
      parent: link.parent,
      vlanId: link.vlanId,
      bond: link.bond,
    };
  });
}
