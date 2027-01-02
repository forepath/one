import {
  defineDecabillContributor,
  dnsProvider,
  domainRegistrar,
} from '@forepath/decabill/backend/util-contributor-host';

import { ResellerInterfaceClient } from './clients/resellerinterface.client';
import {
  RESELLERINTERFACE_CREDENTIALS,
  RESELLERINTERFACE_NAME,
  RESELLERINTERFACE_PROVIDER_ID,
} from './constants/resellerinterface.constants';
import { RESELLERINTERFACE_SETTINGS } from './constants/resellerinterface.settings';
import { ResellerInterfaceDns } from './contributions/resellerinterface.dns';

/** Registrar and DNS share one client, which keeps the sessions of the API. */
const client = new ResellerInterfaceClient();

export default defineDecabillContributor({
  key: RESELLERINTERFACE_PROVIDER_ID,
  family: 'provider',
  displayName: RESELLERINTERFACE_NAME,
  apiVersion: 1,
  settings: RESELLERINTERFACE_SETTINGS,
  contributes: [
    domainRegistrar({ api: client, credentials: RESELLERINTERFACE_CREDENTIALS, currency: 'EUR' }),
    dnsProvider(new ResellerInterfaceDns(client)),
  ],
});
