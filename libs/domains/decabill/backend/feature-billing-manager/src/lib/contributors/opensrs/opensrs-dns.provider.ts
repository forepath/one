import type { DnsAccountProvider, DnsProviderZone } from '../../dns/providers/dns-provider.interface';
import type { ProvisioningCredentials } from '../../utils/provider-env-defaults.utils';
import {
  absoluteName,
  hostName,
  RegistrarZoneFileDnsProvider,
  relativeName,
  unquoted,
  type RegistrarDnsRecord,
  type RegistrarZoneFileApi,
} from '../shared/registrar-dns.provider';

import type { OpsValue } from './opensrs-xml.utils';
import type { OpenSrsClient } from './opensrs.client';
import { OPENSRS_PROVIDER_ID, OPENSRS_PROVIDER_METADATA } from './opensrs.constants';

const NAMESERVERS = ['ns1.systemdns.com', 'ns2.systemdns.com', 'ns3.systemdns.com'];

type Row = Record<string, OpsValue>;

/** Zones exist only for domains registered at OpenSRS. */
class OpenSrsDnsApi implements RegistrarZoneFileApi {
  constructor(private readonly client: OpenSrsClient) {}

  async getZone(name: string, credentials: ProvisioningCredentials): Promise<DnsProviderZone | null> {
    const result = await this.client.call('get_dns_zone', { domain: name }, credentials);

    return result.success ? zoneOf(name, result.attributes['nameservers_ok'] === '1') : null;
  }

  async listZoneNames(credentials: ProvisioningCredentials): Promise<string[]> {
    return (await this.client.listDomains(credentials)).map(({ name }) => name);
  }

  async createZone(name: string, credentials: ProvisioningCredentials): Promise<DnsProviderZone> {
    await this.client.require('create_dns_zone', { domain: name }, credentials);

    return zoneOf(name, false);
  }

  async deleteZone(name: string, credentials: ProvisioningCredentials): Promise<void> {
    await this.client.require('delete_dns_zone', { domain: name }, credentials);
  }

  async listRecords(name: string, credentials: ProvisioningCredentials): Promise<RegistrarDnsRecord[]> {
    const { attributes } = await this.client.require('get_dns_zone', { domain: name }, credentials);
    const byType = attributes['records'];

    if (typeof byType !== 'object' || Array.isArray(byType)) return [];

    return Object.entries(byType).flatMap(([type, rows]) =>
      (Array.isArray(rows) ? rows : Object.values(typeof rows === 'object' ? rows : {})).flatMap((row) =>
        typeof row === 'object' && !Array.isArray(row) ? toRecord(type, row, name) : [],
      ),
    );
  }

  async replaceRecords(
    name: string,
    records: RegistrarDnsRecord[],
    credentials: ProvisioningCredentials,
  ): Promise<void> {
    const byType: Record<string, OpsValue[]> = {};

    for (const record of records) (byType[record.type] ??= []).push(toRow(record, name));

    await this.client.require('set_dns_zone', { domain: name, records: byType }, credentials);
  }
}

export class OpenSrsDnsProvider extends RegistrarZoneFileDnsProvider {
  constructor(
    private readonly client: OpenSrsClient,
    account: Readonly<Record<string, string>> | null = null,
  ) {
    super(
      OPENSRS_PROVIDER_ID,
      OPENSRS_PROVIDER_METADATA.displayName,
      ['A', 'AAAA', 'CNAME', 'TXT', 'MX', 'SRV'],
      new OpenSrsDnsApi(client),
      account,
    );
  }

  protected withAccount(account: Readonly<Record<string, string>>): DnsAccountProvider {
    return new OpenSrsDnsProvider(this.client, account);
  }
}

function zoneOf(name: string, delegated: boolean): DnsProviderZone {
  return { ref: name, name, status: delegated ? 'active' : 'pending', nameservers: [...NAMESERVERS] };
}

function toRecord(type: string, row: Row, zone: string): RegistrarDnsRecord {
  const value = (key: string) => (typeof row[key] === 'string' ? row[key] : '');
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

function toRow(record: RegistrarDnsRecord, zone: string): Row {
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
