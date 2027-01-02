import {
  type DnsAccountProvider,
  RegistrarZoneFileDnsProvider,
} from '@forepath/decabill/backend/util-contributor-host';

import { OpenSrsDnsClient } from '../clients/opensrs-dns.client';
import type { OpenSrsClient } from '../clients/opensrs.client';
import { OPENSRS_NAME, OPENSRS_PROVIDER_ID } from '../constants/opensrs.constants';

/** DNS of domains at OpenSRS, for the installation or bound to the account of a customer. */
export class OpenSrsDns extends RegistrarZoneFileDnsProvider {
  constructor(
    private readonly client: OpenSrsClient,
    account: Readonly<Record<string, string>> | null = null,
  ) {
    super(
      OPENSRS_PROVIDER_ID,
      OPENSRS_NAME,
      ['A', 'AAAA', 'CNAME', 'TXT', 'MX', 'SRV'],
      new OpenSrsDnsClient(client),
      account,
    );
  }

  protected withAccount(account: Readonly<Record<string, string>>): DnsAccountProvider {
    return new OpenSrsDns(this.client, account);
  }
}
