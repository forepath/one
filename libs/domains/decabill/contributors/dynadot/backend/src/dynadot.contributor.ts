import {
  defineDecabillContributor,
  dnsProvider,
  domainRegistrar,
} from '@forepath/decabill/backend/util-contributor-host';

import { DynadotClient } from './clients/dynadot.client';
import { DYNADOT_CREDENTIALS, DYNADOT_NAME, DYNADOT_PROVIDER_ID } from './constants/dynadot.constants';
import { DYNADOT_SETTINGS } from './constants/dynadot.settings';
import { DynadotDns } from './contributions/dynadot.dns';

/** Registrar and DNS share one client, because an account may only have one request at a time. */
const client = new DynadotClient();

export default defineDecabillContributor({
  key: DYNADOT_PROVIDER_ID,
  family: 'provider',
  displayName: DYNADOT_NAME,
  apiVersion: 1,
  settings: DYNADOT_SETTINGS,
  contributes: [
    domainRegistrar({ api: client, credentials: DYNADOT_CREDENTIALS, currency: 'USD' }),
    dnsProvider(new DynadotDns(client)),
  ],
});
