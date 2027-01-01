import {
  DnsProviderError,
  type DnsAccountProvider,
  type DnsProviderZone,
} from '../../dns/providers/dns-provider.interface';
import type { ProvisioningCredentials } from '../../utils/provider-env-defaults.utils';
import { RegistrarError } from '../shared/domain-registrar.types';
import {
  absoluteName,
  hostName,
  RegistrarZoneFileDnsProvider,
  relativeName,
  unquoted,
  type RegistrarDnsRecord,
  type RegistrarZoneFileApi,
} from '../shared/registrar-dns.provider';

import type { DynadotClient } from './dynadot.client';
import { DYNADOT_NAMESERVERS, DYNADOT_PROVIDER_ID, DYNADOT_PROVIDER_METADATA } from './dynadot.constants';

const MAX_MAIN_RECORDS = 20;
const MAX_SUB_RECORDS = 150;

interface DynadotRow {
  record_type?: string;
  record_value1?: string;
  record_value2?: string;
  sub_host?: string;
}

interface DynadotGlue {
  glue_type?: string;
  dns_main_list?: DynadotRow[];
  dns_sub_list?: DynadotRow[];
}

/**
 * Zones exist only for domains registered at Dynadot. Storing records switches the domain to the nameservers of Dynadot
 * at once, so records are refused until the domain uses them.
 */
class DynadotDnsApi implements RegistrarZoneFileApi {
  constructor(private readonly client: DynadotClient) {}

  async getZone(name: string, credentials: ProvisioningCredentials): Promise<DnsProviderZone | null> {
    try {
      return zoneOf(name, isInUse(await this.glue(name, credentials)));
    } catch (error) {
      if (error instanceof RegistrarError && error.code === 'not_found') return null;

      throw error;
    }
  }

  async listZoneNames(credentials: ProvisioningCredentials): Promise<string[]> {
    return (await this.client.listDomains(credentials)).map(({ name }) => name);
  }

  /** Every domain has its zone; there is nothing to create. */
  async createZone(name: string, credentials: ProvisioningCredentials): Promise<DnsProviderZone> {
    const zone = await this.getZone(name, credentials);

    if (!zone) throw new DnsProviderError('Dynadot only hosts zones of domains registered there', false, 404);

    return zone;
  }

  async deleteZone(name: string, credentials: ProvisioningCredentials): Promise<void> {
    const glue = await this.glue(name, credentials);

    if (!isInUse(glue) || (!glue.dns_main_list?.length && !glue.dns_sub_list?.length)) return;

    await this.replaceRecords(name, [], credentials);
  }

  async listRecords(name: string, credentials: ProvisioningCredentials): Promise<RegistrarDnsRecord[]> {
    const glue = await this.glue(name, credentials);

    return [...(glue.dns_main_list ?? []), ...(glue.dns_sub_list ?? [])].map((row) => toRecord(row, name));
  }

  async replaceRecords(
    name: string,
    records: RegistrarDnsRecord[],
    credentials: ProvisioningCredentials,
  ): Promise<void> {
    if (!isInUse(await this.glue(name, credentials))) {
      throw new DnsProviderError('Switch the domain to the nameservers of Dynadot first', false, 409);
    }

    const main = records.filter((record) => record.name === name).map((record) => toRow(record, name));
    const sub = records.filter((record) => record.name !== name).map((record) => toRow(record, name));

    if (main.length > MAX_MAIN_RECORDS || sub.length > MAX_SUB_RECORDS) {
      throw new DnsProviderError(
        `Dynadot allows ${MAX_MAIN_RECORDS} records for the domain and ${MAX_SUB_RECORDS} below it`,
        false,
        400,
      );
    }

    await this.client.request(credentials, 'POST', `/domains/${name}/records`, {
      body: { dns_main_list: main, dns_sub_list: sub, add_dns_to_current_setting: false },
    });
  }

  private async glue(name: string, credentials: ProvisioningCredentials): Promise<DynadotGlue> {
    const data = await this.client.request(credentials, 'GET', `/domains/${name}/records`);

    return (data['glue_info'] as DynadotGlue | undefined) ?? {};
  }
}

export class DynadotDnsProvider extends RegistrarZoneFileDnsProvider {
  constructor(
    private readonly client: DynadotClient,
    account: Readonly<Record<string, string>> | null = null,
  ) {
    super(
      DYNADOT_PROVIDER_ID,
      DYNADOT_PROVIDER_METADATA.displayName,
      ['A', 'AAAA', 'CNAME', 'TXT', 'MX', 'CAA'],
      new DynadotDnsApi(client),
      account,
    );
  }

  protected withAccount(account: Readonly<Record<string, string>>): DnsAccountProvider {
    return new DynadotDnsProvider(this.client, account);
  }
}

function isInUse(glue: DynadotGlue): boolean {
  return (glue.glue_type ?? '').toLowerCase() === 'dns';
}

function zoneOf(name: string, delegated: boolean): DnsProviderZone {
  return { ref: name, name, status: delegated ? 'active' : 'pending', nameservers: [...DYNADOT_NAMESERVERS] };
}

function toRecord(row: DynadotRow, zone: string): RegistrarDnsRecord {
  const type = (row.record_type ?? '').toUpperCase();
  const value = row.record_value1 ?? '';

  return {
    type,
    name: absoluteName(row.sub_host, zone),
    content: type === 'MX' || type === 'CNAME' ? hostName(value) : value,
    ttl: 1,
    priority: type === 'MX' ? Number(row.record_value2) : null,
    proxied: null,
    // Types the add-on does not manage (forwarding, email) keep their second value when the zone is written back.
    ...(type !== 'MX' && row.record_value2 ? { extra: row.record_value2 } : {}),
  } as RegistrarDnsRecord;
}

function toRow(record: RegistrarDnsRecord & { extra?: string }, zone: string): DynadotRow {
  const second = record.type === 'MX' ? String(record.priority ?? 10) : record.extra;

  return {
    record_type: record.type.toLowerCase(),
    record_value1: record.type === 'TXT' ? unquoted(record.content) : record.content,
    ...(second ? { record_value2: second } : {}),
    ...(record.name === zone ? {} : { sub_host: relativeName(record.name, zone) }),
  };
}
