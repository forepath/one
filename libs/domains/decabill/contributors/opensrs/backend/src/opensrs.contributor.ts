import {
  defineDecabillContributor,
  dnsProvider,
  domainRegistrar,
} from '@forepath/decabill/backend/util-contributor-host';

import { OpenSrsClient } from './clients/opensrs.client';
import { OPENSRS_CREDENTIALS, OPENSRS_NAME, OPENSRS_PROVIDER_ID } from './constants/opensrs.constants';
import { OPENSRS_SETTINGS } from './constants/opensrs.settings';
import { OpenSrsDns } from './contributions/opensrs.dns';

/** Registrar and DNS use the same API and account. */
const client = new OpenSrsClient();

export default defineDecabillContributor({
  key: OPENSRS_PROVIDER_ID,
  family: 'provider',
  displayName: OPENSRS_NAME,
  apiVersion: 1,
  settings: OPENSRS_SETTINGS,
  contributes: [
    domainRegistrar({ api: client, credentials: OPENSRS_CREDENTIALS, currency: 'USD' }),
    dnsProvider(new OpenSrsDns(client)),
  ],
});
