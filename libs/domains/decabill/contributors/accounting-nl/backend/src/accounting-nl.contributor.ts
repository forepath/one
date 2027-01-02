import { accountingCountry, defineDecabillContributor } from '@forepath/decabill/backend/util-contributor-host';

import { NETHERLANDS } from './constants/netherlands.constants';

export default defineDecabillContributor({
  key: 'accounting-nl',
  family: 'provider',
  displayName: 'Accounting for the Netherlands',
  apiVersion: 1,
  contributes: [accountingCountry(NETHERLANDS)],
});
