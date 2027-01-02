import {
  type DnsAccountProvider,
  RegistrarZoneFileDnsProvider,
} from '@forepath/decabill/backend/util-contributor-host';

import { DynadotDnsClient } from '../clients/dynadot-dns.client';
import type { DynadotClient } from '../clients/dynadot.client';
import { DYNADOT_NAME, DYNADOT_PROVIDER_ID } from '../constants/dynadot.constants';

/** DNS of domains at Dynadot, for the installation or bound to the account of a customer. */
export class DynadotDns extends RegistrarZoneFileDnsProvider {
  constructor(
    private readonly client: DynadotClient,
    account: Readonly<Record<string, string>> | null = null,
  ) {
    super(
      DYNADOT_PROVIDER_ID,
      DYNADOT_NAME,
      ['A', 'AAAA', 'CNAME', 'TXT', 'MX', 'CAA'],
      new DynadotDnsClient(client),
      account,
    );
  }

  protected withAccount(account: Readonly<Record<string, string>>): DnsAccountProvider {
    return new DynadotDns(this.client, account);
  }
}
