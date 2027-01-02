import { accountingCountry, defineDecabillContributor } from '@forepath/decabill/backend/util-contributor-host';

import { GERMANY } from './constants/germany.constants';

export default defineDecabillContributor({
  key: 'accounting-de',
  family: 'provider',
  displayName: 'Accounting for Germany',
  apiVersion: 1,
  contributes: [accountingCountry(GERMANY)],
});
