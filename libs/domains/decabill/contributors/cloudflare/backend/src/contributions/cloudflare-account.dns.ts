import {
  type DnsAccountCheck,
  type DnsAccountProvider,
  DnsProviderError,
  type DnsProviderZone,
} from '@forepath/decabill/backend/util-contributor-host';

import { CLOUDFLARE_ID_PATTERN, CLOUDFLARE_MAX_PAGES } from '../constants/cloudflare.constants';
import type { CloudflareZone } from '../types/cloudflare.types';
import { mapZone } from '../utils/cloudflare-dns.utils';

import { CloudflareZonesDns } from './cloudflare-zones.dns';

const ZONES_PAGE_SIZE = 50;

/**
 * Cloudflare with the credentials of a customer's account. The API calls are the ones of the operator's provider; only
 * token and account differ, and zones of other accounts the token can reach are never used.
 */
export class CloudflareAccountDns extends CloudflareZonesDns implements DnsAccountProvider {
  constructor(private readonly credentials: Readonly<Record<string, string>>) {
    super();
  }

  override isConfigured(): boolean {
    return Boolean(this.token()) && CLOUDFLARE_ID_PATTERN.test(this.accountId());
  }

  override async getZone(ref: string): Promise<DnsProviderZone | null> {
    this.assertId(ref, 'zone');

    try {
      return this.ownZone(await this.client.request<CloudflareZone>({ method: 'GET', url: `/zones/${ref}` }));
    } catch (error) {
      if (error instanceof DnsProviderError && error.status === 404) return null;

      throw error;
    }
  }

  override async findZoneByName(name: string): Promise<DnsProviderZone | null> {
    const zones = await this.client.request<CloudflareZone[]>({
      method: 'GET',
      url: '/zones',
      params: { name, 'account.id': this.accountId(), per_page: 5 },
    });
    const match = zones.find((zone) => zone.name.toLowerCase() === name.toLowerCase());

    return match ? this.ownZone(match) : null;
  }

  async listZones(): Promise<DnsProviderZone[]> {
    const zones: DnsProviderZone[] = [];

    for (let page = 1; page <= CLOUDFLARE_MAX_PAGES; page++) {
      const envelope = await this.client.requestEnvelope<CloudflareZone[]>({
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

      await this.client.request({
        method: 'GET',
        url: '/zones',
        params: { 'account.id': this.accountId(), per_page: 5 },
      });

      return 'valid';
    } catch (error) {
      return error instanceof DnsProviderError && !error.retryable ? 'rejected' : 'unreachable';
    }
  }

  protected token(): string {
    return this.credentials['CLOUDFLARE_API_TOKEN']?.trim() ?? '';
  }

  protected accountId(): string {
    return this.credentials['CLOUDFLARE_ACCOUNT_ID']?.trim().toLowerCase() ?? '';
  }

  private async isTokenActive(url: string): Promise<boolean> {
    try {
      return (await this.client.request<{ status?: string }>({ method: 'GET', url })).status === 'active';
    } catch (error) {
      if (error instanceof DnsProviderError && !error.retryable) return false;

      throw error;
    }
  }

  private ownZone(zone: CloudflareZone): DnsProviderZone | null {
    return zone.account?.id === this.accountId() ? mapZone(zone) : null;
  }
}
