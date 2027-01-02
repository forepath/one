import {
  absoluteName,
  type DnsProviderRecord,
  type DnsProviderZone,
  hostName,
  type ProvisioningCredentials,
  type RegistrarDnsApi,
  type RegistrarDnsRecord,
  RegistrarError,
  unquoted,
} from '@forepath/decabill/backend/util-contributor-host';

import type { RiRecord } from '../types/resellerinterface.types';
import { asList } from '../utils/resellerinterface.utils';

import type { ResellerInterfaceClient } from './resellerinterface.client';

/** Also hosts zones of domains registered elsewhere. */
export class ResellerInterfaceDnsClient implements RegistrarDnsApi {
  constructor(readonly client: ResellerInterfaceClient) {}

  async getZone(name: string, credentials: ProvisioningCredentials): Promise<DnsProviderZone | null> {
    try {
      const answer = await this.client.call(credentials, 'dns/getZoneDetails', { domain: name });
      const own = asList<string>((answer['vns'] as { hostname?: unknown } | undefined)?.hostname);
      const apex = asList<RiRecord>(answer['records'])
        .filter((record) => record.type === 'NS' && absoluteName(record.name, name) === name)
        .map((record) => record.content);

      return {
        ref: name,
        name,
        status: 'active',
        nameservers: [...new Set((own.length > 0 ? own : apex).map(hostName).filter(Boolean))].sort(),
      };
    } catch (error) {
      if (error instanceof RegistrarError && error.code === 'not_found') return null;

      throw error;
    }
  }

  async listZoneNames(credentials: ProvisioningCredentials): Promise<string[]> {
    return (await this.client.listDomains(credentials)).map(({ name }) => name);
  }

  async createZone(name: string, credentials: ProvisioningCredentials): Promise<DnsProviderZone> {
    await this.client.call(credentials, 'dns/createZone', { domain: name });
    const zone = await this.getZone(name, credentials);

    if (!zone) throw new RegistrarError('ResellerInterface: zone missing', 'unknown', 'unreachable');

    return zone;
  }

  async deleteZone(name: string, credentials: ProvisioningCredentials): Promise<void> {
    await this.client.call(credentials, 'dns/deleteZone', { domain: name });
  }

  async listRecords(name: string, credentials: ProvisioningCredentials): Promise<RegistrarDnsRecord[]> {
    const answer = await this.client.call(credentials, 'dns/getZoneDetails', { domain: name });

    return asList<RiRecord>(answer['records']).map((record): DnsProviderRecord => {
      const priority = Number(record.priority ?? 0);
      const host = ['CNAME', 'MX', 'NS'].includes(record.type);

      return {
        id: String(record.id),
        type: record.type,
        name: absoluteName(record.name, name),
        content: host ? hostName(record.content) : unquoted(record.content ?? ''),
        ttl: record.ttl ?? 1,
        priority: record.type === 'MX' || record.type === 'SRV' ? priority : null,
        proxied: null,
      };
    });
  }
}
