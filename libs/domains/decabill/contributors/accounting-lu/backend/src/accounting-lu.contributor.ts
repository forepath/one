import { accountingCountry, defineDecabillContributor } from '@forepath/decabill/backend/util-contributor-host';

import { LUXEMBOURG } from './constants/luxembourg.constants';

export default defineDecabillContributor({
  key: 'accounting-lu',
  family: 'provider',
  displayName: 'Accounting for Luxembourg',
  apiVersion: 1,
  contributes: [accountingCountry(LUXEMBOURG)],
});
