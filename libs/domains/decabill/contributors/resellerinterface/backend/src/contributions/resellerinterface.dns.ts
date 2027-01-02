import {
  type DnsAccountProvider,
  DnsProviderError,
  type DnsProviderRecord,
  type DnsProviderRecordInput,
  type DnsRecordType,
  type DnsZoneDnssec,
  RegistrarDnsProvider,
} from '@forepath/decabill/backend/util-contributor-host';

import { ResellerInterfaceDnsClient } from '../clients/resellerinterface-dns.client';
import type { ResellerInterfaceClient } from '../clients/resellerinterface.client';
import { RESELLERINTERFACE_NAME, RESELLERINTERFACE_PROVIDER_ID } from '../constants/resellerinterface.constants';
import { toFields } from '../utils/resellerinterface-dns.utils';

const RECORD_TYPES: readonly DnsRecordType[] = ['A', 'AAAA', 'CNAME', 'TXT', 'MX', 'SRV', 'CAA', 'NS'];
const ID_PATTERN = /^\d{1,18}$/;

/** DNS at ResellerInterface, for the installation or bound to the account of a customer. */
export class ResellerInterfaceDns extends RegistrarDnsProvider<ResellerInterfaceDnsClient> {
  constructor(
    private readonly client: ResellerInterfaceClient,
    account: Readonly<Record<string, string>> | null = null,
  ) {
    super(
      RESELLERINTERFACE_PROVIDER_ID,
      RESELLERINTERFACE_NAME,
      RECORD_TYPES,
      new ResellerInterfaceDnsClient(client),
      account,
    );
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

  protected withAccount(account: Readonly<Record<string, string>>): DnsAccountProvider {
    return new ResellerInterfaceDns(this.client, account);
  }

  private recordId(ref: string, recordId: string): number {
    this.assertZone(ref);

    if (!ID_PATTERN.test(recordId)) throw new DnsProviderError('Record not found', false, 404);

    return Number(recordId);
  }
}
