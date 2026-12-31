import type { DnsRecordType } from '../../dns/constants/dns.constants';
import type {
  DnsAccountProvider,
  DnsProviderRecord,
  DnsProviderRecordInput,
  DnsProviderZone,
  DnsZoneDnssec,
} from '../../dns/providers/dns-provider.interface';
import { DnsProviderError } from '../../dns/providers/dns-provider.interface';
import type { ProvisioningCredentials } from '../../utils/provider-env-defaults.utils';
import { RegistrarError } from '../shared/domain-registrar.types';
import {
  absoluteName,
  hostName,
  RegistrarDnsProvider,
  unquoted,
  type RegistrarDnsApi,
  type RegistrarDnsRecord,
} from '../shared/registrar-dns.provider';

import type { ResellerInterfaceClient } from './resellerinterface.client';
import { RESELLERINTERFACE_PROVIDER_ID, RESELLERINTERFACE_PROVIDER_METADATA } from './resellerinterface.constants';

const RECORD_TYPES: readonly DnsRecordType[] = ['A', 'AAAA', 'CNAME', 'TXT', 'MX', 'SRV', 'CAA', 'NS'];
const ID_PATTERN = /^\d{1,18}$/;

interface RiRecord {
  id: number;
  name?: string;
  ttl?: number;
  type: string;
  priority?: number | null;
  content?: string;
}

/** Also hosts zones of domains registered elsewhere. */
class ResellerInterfaceDnsApi implements RegistrarDnsApi {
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

export class ResellerInterfaceDnsProvider extends RegistrarDnsProvider<ResellerInterfaceDnsApi> {
  constructor(
    private readonly client: ResellerInterfaceClient,
    account: Readonly<Record<string, string>> | null = null,
  ) {
    super(
      RESELLERINTERFACE_PROVIDER_ID,
      RESELLERINTERFACE_PROVIDER_METADATA.displayName,
      RECORD_TYPES,
      new ResellerInterfaceDnsApi(client),
      account,
    );
  }

  protected withAccount(account: Readonly<Record<string, string>>): DnsAccountProvider {
    return new ResellerInterfaceDnsProvider(this.client, account);
  }

  async createRecord(ref: string, input: DnsProviderRecordInput): Promise<DnsProviderRecord> {
    this.assertZone(ref);

    return await this.guard(async () => {
      const before = new Set((await this.load(ref)).map((record) => record.id));

      await this.client.call(this.credentials(), 'dns/createRecord', { domain: ref, ...toFields(input) });
      const created = (await this.load(ref)).find(
        (record) => !before.has(record.id) && record.type === input.type && record.name === input.name,
      );

      if (!created) throw new DnsProviderError('ResellerInterface did not create the record', true);

      return created;
    });
  }

  async updateRecord(ref: string, recordId: string, input: DnsProviderRecordInput): Promise<DnsProviderRecord> {
    const id = this.recordId(ref, recordId);

    return await this.guard(async () => {
      await this.client.call(this.credentials(), 'dns/updateRecord', { domain: ref, id, ...toFields(input) });
      const updated = (await this.load(ref)).find((record) => record.id === recordId);

      if (!updated) throw new DnsProviderError('Record not found', false, 404);

      return updated;
    });
  }

  async deleteRecord(ref: string, recordId: string): Promise<void> {
    const id = this.recordId(ref, recordId);

    await this.guard(() => this.client.call(this.credentials(), 'dns/deleteRecord', { domain: ref, id }));
  }

  async getDnssec(ref: string): Promise<DnsZoneDnssec> {
    this.assertZone(ref);

    return await this.guard(async () => {
      const [ds] = await this.client.zoneKeys(ref, this.credentials());

      return { enabled: ds !== undefined, ds: ds ?? null };
    });
  }

  async setDnssec(ref: string, enabled: boolean): Promise<DnsZoneDnssec> {
    this.assertZone(ref);
    await this.guard(() =>
      this.client.call(this.credentials(), enabled ? 'dns/enableDnssec' : 'dns/disableDnssec', { domain: ref }),
    );

    return enabled ? { ...(await this.getDnssec(ref)), enabled: true } : { enabled: false, ds: null };
  }

  private recordId(ref: string, recordId: string): number {
    this.assertZone(ref);

    if (!ID_PATTERN.test(recordId)) throw new DnsProviderError('Record not found', false, 404);

    return Number(recordId);
  }
}

function toFields(input: DnsProviderRecordInput): Record<string, string | number> {
  return {
    name: input.name,
    type: input.type,
    content: input.content,
    ...(input.ttl > 1 ? { ttl: input.ttl } : {}),
    ...(input.type === 'MX' || input.type === 'SRV'
      ? { priority: input.priority ?? (input.type === 'MX' ? 10 : 0) }
      : {}),
  };
}

function asList<T>(value: unknown): T[] {
  return Array.isArray(value)
    ? (value as T[])
    : value && typeof value === 'object'
      ? (Object.values(value) as T[])
      : [];
}
