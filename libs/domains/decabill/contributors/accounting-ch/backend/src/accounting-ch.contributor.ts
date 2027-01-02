import { accountingCountry, defineDecabillContributor } from '@forepath/decabill/backend/util-contributor-host';

import { SWITZERLAND } from './constants/switzerland.constants';

export default defineDecabillContributor({
  key: 'accounting-ch',
  family: 'provider',
  displayName: 'Accounting for Switzerland',
  apiVersion: 1,
  contributes: [accountingCountry(SWITZERLAND)],
});
