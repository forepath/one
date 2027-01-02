import { defineDecabillContributor, postalProvider } from '@forepath/decabill/backend/util-contributor-host';

import { PINGEN_NAME, PINGEN_PROVIDER_TYPE } from './constants/pingen.constants';
import { PINGEN_SETTINGS } from './constants/pingen.settings';
import { PingenPostal } from './contributions/pingen.postal';

export default defineDecabillContributor({
  key: PINGEN_PROVIDER_TYPE,
  family: 'provider',
  displayName: PINGEN_NAME,
  apiVersion: 1,
  settings: PINGEN_SETTINGS,
  contributes: [postalProvider(PingenPostal)],
});
