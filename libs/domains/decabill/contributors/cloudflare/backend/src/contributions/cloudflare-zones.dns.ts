import {
  DNS_RECORD_TYPES,
  type DnsProvider,
  type DnsProviderCapabilities,
  DnsProviderError,
  type DnsProviderRecord,
  type DnsProviderRecordFilter,
  type DnsProviderRecordInput,
  type DnsProviderZone,
  type DnsZoneDnssec,
} from '@forepath/decabill/backend/util-contributor-host';
import type { AxiosRequestConfig } from 'axios';

import { CloudflareClient } from '../clients/cloudflare.client';
import {
  CLOUDFLARE_ID_PATTERN,
  CLOUDFLARE_MAX_PAGES,
  CLOUDFLARE_NAME,
  CLOUDFLARE_PROVIDER_ID,
} from '../constants/cloudflare.constants';
import type { CloudflareDnssec, CloudflareRecord, CloudflareZone } from '../types/cloudflare.types';
import { mapDnssec, mapRecord, mapZone, toPayload } from '../utils/cloudflare-dns.utils';

const PAGE_SIZE = 100;

/** What both providers do: with the account of the operator and with the account of a customer. */
export abstract class CloudflareZonesDns implements DnsProvider {
  protected readonly client = new CloudflareClient(() => this.token());

  getType(): string {
    return CLOUDFLARE_PROVIDER_ID;
  }

  getDisplayName(): string {
    return CLOUDFLARE_NAME;
  }

  getCapabilities(): DnsProviderCapabilities {
    return { recordTypes: DNS_RECORD_TYPES, zoneCreation: true, proxied: true };
  }

  isConfigured(): boolean {
    return Boolean(this.token());
  }

  isValidZoneRef(ref: string): boolean {
    return typeof ref === 'string' && CLOUDFLARE_ID_PATTERN.test(ref);
  }

  async getZone(ref: string): Promise<DnsProviderZone | null> {
    this.assertId(ref, 'zone');

    try {
      const zone = await this.client.request<CloudflareZone>({ method: 'GET', url: `/zones/${ref}` });

      return mapZone(zone);
    } catch (error) {
      if (error instanceof DnsProviderError && error.status === 404) {
        return null;
      }

      throw error;
    }
  }

  async findZoneByName(name: string): Promise<DnsProviderZone | null> {
    const zones = await this.client.request<CloudflareZone[]>({
      method: 'GET',
      url: '/zones',
      params: { name, per_page: 5 },
    });
    const match = zones.find((zone) => zone.name.toLowerCase() === name.toLowerCase());

    return match ? mapZone(match) : null;
  }

  async createZone(name: string): Promise<DnsProviderZone> {
    const accountId = this.accountId();

    if (!CLOUDFLARE_ID_PATTERN.test(accountId)) {
      throw new DnsProviderError('CLOUDFLARE_ACCOUNT_ID is not configured', false);
    }

    const zone = await this.client.request<CloudflareZone>({
      method: 'POST',
      url: '/zones',
      data: { name, account: { id: accountId }, type: 'full' },
    });

    return mapZone(zone);
  }

  async deleteZone(ref: string): Promise<void> {
    this.assertId(ref, 'zone');
    await this.client.request({ method: 'DELETE', url: `/zones/${ref}` });
  }

  async getDnssec(ref: string): Promise<DnsZoneDnssec> {
    return mapDnssec(await this.client.request<CloudflareDnssec>(await this.dnssecRequest(ref, 'GET')));
  }

  async setDnssec(ref: string, enabled: boolean): Promise<DnsZoneDnssec> {
    return mapDnssec(
      await this.client.request<CloudflareDnssec>({
        ...(await this.dnssecRequest(ref, 'PATCH')),
        data: { status: enabled ? 'active' : 'disabled' },
      }),
    );
  }

  async listRecords(ref: string, filter?: DnsProviderRecordFilter): Promise<DnsProviderRecord[]> {
    this.assertId(ref, 'zone');
    const records: DnsProviderRecord[] = [];
    const baseParams: Record<string, string | number> = { per_page: PAGE_SIZE };

    if (filter?.name) {
      baseParams['name'] = filter.name;
    } else if (filter?.withinName) {
      // Pre-filter at Cloudflare; callers confine again (the root itself does not end with ".root").
      baseParams['name.endswith'] = filter.withinName;
    }

    if (filter?.type) {
      baseParams['type'] = filter.type;
    }

    for (let page = 1; page <= CLOUDFLARE_MAX_PAGES; page++) {
      const envelope = await this.client.requestEnvelope<CloudflareRecord[]>({
        method: 'GET',
        url: `/zones/${ref}/dns_records`,
        params: { ...baseParams, page },
      });

      records.push(...(envelope.result ?? []).map((record) => mapRecord(record)));

      const totalPages = envelope.result_info?.total_pages ?? 1;

      if (page >= totalPages) {
        break;
      }
    }

    return records;
  }

  async getRecord(ref: string, recordId: string): Promise<DnsProviderRecord | null> {
    this.assertId(ref, 'zone');

    if (!CLOUDFLARE_ID_PATTERN.test(recordId)) {
      return null;
    }

    try {
      return mapRecord(
        await this.client.request<CloudflareRecord>({ method: 'GET', url: `/zones/${ref}/dns_records/${recordId}` }),
      );
    } catch (error) {
      if (error instanceof DnsProviderError && (error.status === 404 || error.status === 400)) {
        return null;
      }

      throw error;
    }
  }

  async createRecord(ref: string, input: DnsProviderRecordInput): Promise<DnsProviderRecord> {
    this.assertId(ref, 'zone');

    return mapRecord(
      await this.client.request<CloudflareRecord>({
        method: 'POST',
        url: `/zones/${ref}/dns_records`,
        data: toPayload(input),
      }),
    );
  }

  async updateRecord(ref: string, recordId: string, input: DnsProviderRecordInput): Promise<DnsProviderRecord> {
    this.assertId(ref, 'zone');
    this.assertId(recordId, 'record');

    return mapRecord(
      await this.client.request<CloudflareRecord>({
        method: 'PUT',
        url: `/zones/${ref}/dns_records/${recordId}`,
        data: toPayload(input),
      }),
    );
  }

  async deleteRecord(ref: string, recordId: string): Promise<void> {
    this.assertId(ref, 'zone');
    this.assertId(recordId, 'record');
    await this.client.request({ method: 'DELETE', url: `/zones/${ref}/dns_records/${recordId}` });
  }

  protected abstract token(): string;

  /** Account new zones are created in. */
  protected abstract accountId(): string;

  protected assertId(id: string, kind: 'zone' | 'record'): void {
    if (!CLOUDFLARE_ID_PATTERN.test(id)) {
      throw new DnsProviderError(`Invalid Cloudflare ${kind} reference`, false, 400);
    }
  }

  /** `getZone` first: it leaves out zones that do not belong to a bound account. */
  private async dnssecRequest(ref: string, method: 'GET' | 'PATCH'): Promise<AxiosRequestConfig> {
    if (!(await this.getZone(ref))) throw new DnsProviderError('Zone not found', false, 404);

    return { method, url: `/zones/${ref}/dnssec` };
  }
}
