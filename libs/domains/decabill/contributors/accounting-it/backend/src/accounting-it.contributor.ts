import { accountingCountry, defineDecabillContributor } from '@forepath/decabill/backend/util-contributor-host';

import { ITALY } from './constants/italy.constants';

export default defineDecabillContributor({
  key: 'accounting-it',
  family: 'provider',
  displayName: 'Accounting for Italy',
  apiVersion: 1,
  contributes: [accountingCountry(ITALY)],
});
