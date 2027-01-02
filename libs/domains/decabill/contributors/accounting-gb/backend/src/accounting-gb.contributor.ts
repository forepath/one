import { accountingCountry, defineDecabillContributor } from '@forepath/decabill/backend/util-contributor-host';

import { UNITED_KINGDOM } from './constants/united-kingdom.constants';

export default defineDecabillContributor({
  key: 'accounting-gb',
  family: 'provider',
  displayName: 'Accounting for the United Kingdom',
  apiVersion: 1,
  contributes: [accountingCountry(UNITED_KINGDOM)],
});
