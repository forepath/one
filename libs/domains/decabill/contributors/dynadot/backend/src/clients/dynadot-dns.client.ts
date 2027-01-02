import {
  DnsProviderError,
  type DnsProviderZone,
  type ProvisioningCredentials,
  type RegistrarDnsRecord,
  RegistrarError,
  type RegistrarZoneFileApi,
} from '@forepath/decabill/backend/util-contributor-host';

import type { DynadotGlue } from '../types/dynadot.types';
import { isInUse, toRecord, toRow, zoneOf } from '../utils/dynadot-dns.utils';

import type { DynadotClient } from './dynadot.client';

const MAX_MAIN_RECORDS = 20;
const MAX_SUB_RECORDS = 150;

/**
 * Zones exist only for domains registered at Dynadot. Storing records switches the domain to the nameservers of Dynadot
 * at once, so records are refused until the domain uses them.
 */
export class DynadotDnsClient implements RegistrarZoneFileApi {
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
