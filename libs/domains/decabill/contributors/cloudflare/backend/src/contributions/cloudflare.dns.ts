import type { DnsProviderAccounts } from '@forepath/decabill/backend/util-contributor-host';

import { CLOUDFLARE_CREDENTIALS } from '../constants/cloudflare.constants';
import { CLOUDFLARE_SETTINGS } from '../constants/cloudflare.settings';

import { CloudflareAccountDns } from './cloudflare-account.dns';
import { CloudflareZonesDns } from './cloudflare-zones.dns';

/**
 * DNS of Cloudflare with the account of the operator. The token needs the right to edit DNS, and for zones of customers
 * to create and read zones. Settings are read per call, so overrides of a tenant apply without a restart.
 */
export class CloudflareDns extends CloudflareZonesDns {
  /** Customers connect their own account with an API token and the account id. */
  readonly accounts: DnsProviderAccounts = {
    fields: CLOUDFLARE_CREDENTIALS,
    bind: (credentials) => new CloudflareAccountDns(credentials),
  };

  protected token(): string {
    return CLOUDFLARE_SETTINGS.values.apiToken ?? '';
  }

  protected accountId(): string {
    return CLOUDFLARE_SETTINGS.values.accountId?.toLowerCase() ?? '';
  }
}
