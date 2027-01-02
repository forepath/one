import {
  absoluteName,
  type DnsProviderZone,
  hostName,
  type RegistrarDnsRecord,
  relativeName,
  unquoted,
} from '@forepath/decabill/backend/util-contributor-host';

import type { OpsRow } from '../types/opensrs-xml.types';

const NAMESERVERS = ['ns1.systemdns.com', 'ns2.systemdns.com', 'ns3.systemdns.com'];

export function zoneOf(name: string, delegated: boolean): DnsProviderZone {
  return { ref: name, name, status: delegated ? 'active' : 'pending', nameservers: [...NAMESERVERS] };
}

export function toRecord(type: string, row: OpsRow, zone: string): RegistrarDnsRecord {
  const value = (key: string): string => (typeof row[key] === 'string' ? row[key] : '');
  const base = { type, name: absoluteName(value('subdomain'), zone), ttl: 1, priority: null, proxied: null };

  switch (type) {
    case 'A':
      return { ...base, content: value('ip_address') };
    case 'AAAA':
      return { ...base, content: value('ipv6_address') };
    case 'MX':
      return { ...base, content: hostName(value('hostname')), priority: Number(value('priority')) };
    case 'SRV':
      return {
        ...base,
        content: `${Number(value('weight'))} ${Number(value('port'))} ${hostName(value('hostname'))}`,
        priority: Number(value('priority')),
      };
    case 'TXT':
      return { ...base, content: value('text') };
    default:
      return { ...base, content: hostName(value('hostname')) };
  }
}

export function toRow(record: RegistrarDnsRecord, zone: string): OpsRow {
  const subdomain = relativeName(record.name, zone);

  switch (record.type) {
    case 'A':
      return { subdomain, ip_address: record.content };
    case 'AAAA':
      return { subdomain, ipv6_address: record.content };
    case 'MX':
      return { subdomain, hostname: record.content, priority: String(record.priority ?? 10) };

    case 'SRV': {
      const [weight, port, hostname] = record.content.split(/\s+/);

      return { subdomain, priority: String(record.priority ?? 0), weight, port, hostname };
    }

    case 'TXT':
      return { subdomain, text: unquoted(record.content) };
    default:
      return { subdomain, hostname: record.content };
  }
}
