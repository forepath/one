import { Injectable, Logger } from '@nestjs/common';
import axios, { type AxiosError, type AxiosRequestConfig } from 'axios';

import { DNS_RECORD_TYPES, type DnsZoneStatus } from '../constants/dns.constants';

import {
  DnsProviderError,
  type DnsAccountCheck,
  type DnsAccountProvider,
  type DnsProvider,
  type DnsProviderAccounts,
  type DnsProviderCapabilities,
  type DnsProviderRecord,
  type DnsProviderRecordFilter,
  type DnsProviderRecordInput,
  type DnsProviderZone,
  type DnsZoneDnssec,
} from './dns-provider.interface';

export const CLOUDFLARE_DNS_PROVIDER_TYPE = 'cloudflare';
const API_BASE = 'https://api.cloudflare.com/client/v4';
/** Cloudflare zone, record and account ids are 32 lower-case hex characters. */
const CLOUDFLARE_ID_PATTERN = /^[0-9a-f]{32}$/;
const PAGE_SIZE = 100;
const ZONES_PAGE_SIZE = 50;
/** Hard cap per listing (protects memory and the provider rate limit). */
const MAX_PAGES = 50;
const REQUEST_TIMEOUT_MS = 15_000;
const MAX_ERROR_MESSAGE_LENGTH = 300;

interface CloudflareEnvelope<T> {
  success?: boolean;
  result: T;
  errors?: Array<{ code?: number; message?: string }>;
  result_info?: { page?: number; total_pages?: number };
}

interface CloudflareZone {
  id: string;
  name: string;
  status?: string;
  name_servers?: string[];
  account?: { id?: string };
}

interface CloudflareDnssec {
  status?: string;
  key_tag?: number | null;
  algorithm?: string | null;
  digest_type?: string | null;
  digest?: string | null;
  public_key?: string | null;
}

interface CloudflareRecord {
  id: string;
  type: string;
  name: string;
  content: string;
  ttl: number;
  priority?: number;
  proxied?: boolean;
  data?: { weight?: number; port?: number; target?: string; flags?: number; tag?: string; value?: string };
}

/**
 * Cloudflare DNS (built-in DNS provider). Settings (console catalog, Providers → DNS): `CLOUDFLARE_API_TOKEN` (zone DNS
 * edit; zone create / read for customer zone self-service) and `CLOUDFLARE_ACCOUNT_ID` (account new customer zones are
 * created in). Both are read per call, so tenant overrides apply without a restart.
 */
@Injectable()
export class CloudflareDnsProvider implements DnsProvider {
  protected readonly logger = new Logger(CloudflareDnsProvider.name);

  /** Customers connect their own account with an API token and the account id. */
  readonly accounts: DnsProviderAccounts = {
    fields: [
      { envKey: 'CLOUDFLARE_API_TOKEN', label: 'API token', sensitive: true, type: 'string', required: true },
      { envKey: 'CLOUDFLARE_ACCOUNT_ID', label: 'Account ID', sensitive: false, type: 'string', required: true },
    ],
    bind: (credentials) => new CloudflareAccountDnsProvider(credentials),
  };

  getType(): string {
    return CLOUDFLARE_DNS_PROVIDER_TYPE;
  }

  getDisplayName(): string {
    return 'Cloudflare';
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
      const zone = await this.request<CloudflareZone>({ method: 'GET', url: `/zones/${ref}` });

      return this.mapZone(zone);
    } catch (error) {
      if (error instanceof DnsProviderError && error.status === 404) {
        return null;
      }

      throw error;
    }
  }

  async findZoneByName(name: string): Promise<DnsProviderZone | null> {
    const zones = await this.request<CloudflareZone[]>({
      method: 'GET',
      url: '/zones',
      params: { name, per_page: 5 },
    });
    const match = zones.find((zone) => zone.name.toLowerCase() === name.toLowerCase());

    return match ? this.mapZone(match) : null;
  }

  async createZone(name: string): Promise<DnsProviderZone> {
    const accountId = this.accountId();

    if (!CLOUDFLARE_ID_PATTERN.test(accountId)) {
      throw new DnsProviderError('CLOUDFLARE_ACCOUNT_ID is not configured', false);
    }

    const zone = await this.request<CloudflareZone>({
      method: 'POST',
      url: '/zones',
      data: { name, account: { id: accountId }, type: 'full' },
    });

    return this.mapZone(zone);
  }

  async deleteZone(ref: string): Promise<void> {
    this.assertId(ref, 'zone');
    await this.request({ method: 'DELETE', url: `/zones/${ref}` });
  }

  async getDnssec(ref: string): Promise<DnsZoneDnssec> {
    return this.mapDnssec(await this.request<CloudflareDnssec>(await this.dnssecRequest(ref, 'GET')));
  }

  async setDnssec(ref: string, enabled: boolean): Promise<DnsZoneDnssec> {
    return this.mapDnssec(
      await this.request<CloudflareDnssec>({
        ...(await this.dnssecRequest(ref, 'PATCH')),
        data: { status: enabled ? 'active' : 'disabled' },
      }),
    );
  }

  /** `getZone` first: it leaves out zones that do not belong to a bound account. */
  private async dnssecRequest(ref: string, method: 'GET' | 'PATCH'): Promise<AxiosRequestConfig> {
    if (!(await this.getZone(ref))) throw new DnsProviderError('Zone not found', false, 404);

    return { method, url: `/zones/${ref}/dnssec` };
  }

  private mapDnssec(dnssec: CloudflareDnssec): DnsZoneDnssec {
    const { key_tag: keyTag, algorithm, digest_type: digestType, digest, public_key: publicKey } = dnssec;

    return {
      enabled: dnssec.status === 'active' || dnssec.status === 'pending',
      ds:
        keyTag && algorithm && digestType && digest
          ? {
              keyTag,
              algorithm: Number(algorithm),
              digestType: Number(digestType),
              digest: digest.toUpperCase(),
              ...(publicKey ? { publicKey } : {}),
            }
          : null,
    };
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

    for (let page = 1; page <= MAX_PAGES; page++) {
      const envelope = await this.requestEnvelope<CloudflareRecord[]>({
        method: 'GET',
        url: `/zones/${ref}/dns_records`,
        params: { ...baseParams, page },
      });

      records.push(...(envelope.result ?? []).map((record) => this.mapRecord(record)));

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
      return this.mapRecord(
        await this.request<CloudflareRecord>({ method: 'GET', url: `/zones/${ref}/dns_records/${recordId}` }),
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

    return this.mapRecord(
      await this.request<CloudflareRecord>({
        method: 'POST',
        url: `/zones/${ref}/dns_records`,
        data: this.toPayload(input),
      }),
    );
  }

  async updateRecord(ref: string, recordId: string, input: DnsProviderRecordInput): Promise<DnsProviderRecord> {
    this.assertId(ref, 'zone');
    this.assertId(recordId, 'record');

    return this.mapRecord(
      await this.request<CloudflareRecord>({
        method: 'PUT',
        url: `/zones/${ref}/dns_records/${recordId}`,
        data: this.toPayload(input),
      }),
    );
  }

  async deleteRecord(ref: string, recordId: string): Promise<void> {
    this.assertId(ref, 'zone');
    this.assertId(recordId, 'record');
    await this.request({ method: 'DELETE', url: `/zones/${ref}/dns_records/${recordId}` });
  }

  private toPayload(input: DnsProviderRecordInput): Record<string, unknown> {
    const proxiable = input.type === 'A' || input.type === 'AAAA' || input.type === 'CNAME';
    const payload: Record<string, unknown> = {
      type: input.type,
      name: input.name,
      ttl: input.ttl,
      ...(proxiable ? { proxied: input.proxied === true } : {}),
    };

    if (input.type === 'SRV') {
      const [weight, port, target] = input.content.split(/\s+/);

      payload['data'] = {
        priority: input.priority ?? 0,
        weight: Number(weight),
        port: Number(port),
        target,
      };
    } else if (input.type === 'CAA') {
      const match = /^(\d+)\s+(\S+)\s+"(.*)"$/.exec(input.content);

      payload['data'] = { flags: Number(match?.[1] ?? 0), tag: match?.[2] ?? 'issue', value: match?.[3] ?? '' };
    } else {
      payload['content'] = input.content;

      if (input.type === 'MX') {
        payload['priority'] = input.priority ?? 10;
      }
    }

    return payload;
  }

  protected mapZone(zone: CloudflareZone): DnsProviderZone {
    return {
      ref: zone.id,
      name: zone.name.toLowerCase(),
      status: this.mapZoneStatus(zone.status),
      nameservers: Array.isArray(zone.name_servers) ? zone.name_servers.map((ns) => ns.toLowerCase()) : [],
    };
  }

  private mapZoneStatus(status: string | undefined): DnsZoneStatus {
    switch (status) {
      case 'active':
        return 'active';
      case 'pending':
      case 'initializing':
        return 'pending';
      default:
        return 'error';
    }
  }

  private mapRecord(record: CloudflareRecord): DnsProviderRecord {
    let content = record.content;

    if (record.type === 'SRV' && record.data) {
      content = `${record.data.weight ?? 0} ${record.data.port ?? 0} ${record.data.target ?? ''}`;
    } else if (record.type === 'CAA' && record.data) {
      content = `${record.data.flags ?? 0} ${record.data.tag ?? ''} "${record.data.value ?? ''}"`;
    }

    return {
      id: record.id,
      type: record.type,
      name: record.name.toLowerCase().replace(/\.$/, ''),
      content,
      ttl: record.ttl,
      priority: record.priority ?? null,
      proxied: typeof record.proxied === 'boolean' ? record.proxied : null,
    };
  }

  protected token(): string {
    return process.env.CLOUDFLARE_API_TOKEN?.trim() ?? '';
  }

  /** Account new zones are created in. */
  protected accountId(): string {
    return process.env.CLOUDFLARE_ACCOUNT_ID?.trim().toLowerCase() ?? '';
  }

  protected assertId(id: string, kind: 'zone' | 'record'): void {
    if (!CLOUDFLARE_ID_PATTERN.test(id)) {
      throw new DnsProviderError(`Invalid Cloudflare ${kind} reference`, false, 400);
    }
  }

  protected async request<T>(config: AxiosRequestConfig): Promise<T> {
    return (await this.requestEnvelope<T>(config)).result;
  }

  protected async requestEnvelope<T>(config: AxiosRequestConfig): Promise<CloudflareEnvelope<T>> {
    const token = this.token();

    if (!token) {
      throw new DnsProviderError('Cloudflare DNS is not configured (CLOUDFLARE_API_TOKEN)', false);
    }

    try {
      const response = await axios.request<CloudflareEnvelope<T>>({
        ...config,
        baseURL: API_BASE,
        timeout: REQUEST_TIMEOUT_MS,
        maxRedirects: 0,
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      });

      return response.data;
    } catch (error) {
      throw this.toProviderError(error as AxiosError<CloudflareEnvelope<unknown>>);
    }
  }

  private toProviderError(error: AxiosError<CloudflareEnvelope<unknown>>): DnsProviderError {
    const status = error.response?.status;
    const providerMessage = error.response?.data?.errors
      ?.map((entry) => entry.message)
      .filter((message): message is string => typeof message === 'string' && message.length > 0)
      .join('; ');
    const message = (providerMessage || error.message || 'Cloudflare request failed').slice(
      0,
      MAX_ERROR_MESSAGE_LENGTH,
    );
    const retryable = status === undefined || status === 429 || status >= 500;

    if (retryable) {
      this.logger.warn(`Cloudflare request failed (${status ?? 'network'}): ${message}`);
    }

    return new DnsProviderError(`Cloudflare: ${message}`, retryable, status);
  }
}

/**
 * Cloudflare with the credentials of a customer's account. The API calls are the ones of the operator's provider; only
 * token and account differ, and zones of other accounts the token can reach are never used.
 */
class CloudflareAccountDnsProvider extends CloudflareDnsProvider implements DnsAccountProvider {
  constructor(private readonly credentials: Readonly<Record<string, string>>) {
    super();
  }

  override isConfigured(): boolean {
    return Boolean(this.token()) && CLOUDFLARE_ID_PATTERN.test(this.accountId());
  }

  override async getZone(ref: string): Promise<DnsProviderZone | null> {
    this.assertId(ref, 'zone');

    try {
      return this.ownZone(await this.request<CloudflareZone>({ method: 'GET', url: `/zones/${ref}` }));
    } catch (error) {
      if (error instanceof DnsProviderError && error.status === 404) return null;

      throw error;
    }
  }

  override async findZoneByName(name: string): Promise<DnsProviderZone | null> {
    const zones = await this.request<CloudflareZone[]>({
      method: 'GET',
      url: '/zones',
      params: { name, 'account.id': this.accountId(), per_page: 5 },
    });
    const match = zones.find((zone) => zone.name.toLowerCase() === name.toLowerCase());

    return match ? this.ownZone(match) : null;
  }

  async listZones(): Promise<DnsProviderZone[]> {
    const zones: DnsProviderZone[] = [];

    for (let page = 1; page <= MAX_PAGES; page++) {
      const envelope = await this.requestEnvelope<CloudflareZone[]>({
        method: 'GET',
        url: '/zones',
        params: { 'account.id': this.accountId(), per_page: ZONES_PAGE_SIZE, page },
      });

      for (const zone of envelope.result ?? []) {
        const own = this.ownZone(zone);

        if (own) zones.push(own);
      }

      if (page >= (envelope.result_info?.total_pages ?? 1)) break;
    }

    return zones;
  }

  /**
   * Tokens of a user and of an account are checked at different endpoints; afterwards the zones must be readable.
   * Cloudflare does not tell whether a token may write: a read-only token fails at the first change.
   */
  async verifyCredentials(): Promise<DnsAccountCheck> {
    if (!this.isConfigured()) return this.token() && this.accountId() ? 'rejected' : 'missing';

    try {
      if (!(await this.isTokenActive('/user/tokens/verify'))) {
        if (!(await this.isTokenActive(`/accounts/${this.accountId()}/tokens/verify`))) return 'rejected';
      }

      await this.request({ method: 'GET', url: '/zones', params: { 'account.id': this.accountId(), per_page: 5 } });

      return 'valid';
    } catch (error) {
      return error instanceof DnsProviderError && !error.retryable ? 'rejected' : 'unreachable';
    }
  }

  private async isTokenActive(url: string): Promise<boolean> {
    try {
      return (await this.request<{ status?: string }>({ method: 'GET', url })).status === 'active';
    } catch (error) {
      if (error instanceof DnsProviderError && !error.retryable) return false;

      throw error;
    }
  }

  private ownZone(zone: CloudflareZone): DnsProviderZone | null {
    return zone.account?.id === this.accountId() ? this.mapZone(zone) : null;
  }

  protected override token(): string {
    return this.credentials['CLOUDFLARE_API_TOKEN']?.trim() ?? '';
  }

  protected override accountId(): string {
    return this.credentials['CLOUDFLARE_ACCOUNT_ID']?.trim().toLowerCase() ?? '';
  }
}
