import type {
  DnsProviderZone,
  ProvisioningCredentials,
  RegistrarDnsRecord,
  RegistrarZoneFileApi,
} from '@forepath/decabill/backend/util-contributor-host';

import type { OpsValue } from '../types/opensrs-xml.types';
import { toRecord, toRow, zoneOf } from '../utils/opensrs-dns.utils';

import type { OpenSrsClient } from './opensrs.client';

/** Zones exist only for domains registered at OpenSRS. */
export class OpenSrsDnsClient implements RegistrarZoneFileApi {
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
