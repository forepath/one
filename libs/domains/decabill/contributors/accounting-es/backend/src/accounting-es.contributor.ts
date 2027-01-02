import { accountingCountry, defineDecabillContributor } from '@forepath/decabill/backend/util-contributor-host';

import { SPAIN } from './constants/spain.constants';

export default defineDecabillContributor({
  key: 'accounting-es',
  family: 'provider',
  displayName: 'Accounting for Spain',
  apiVersion: 1,
  contributes: [accountingCountry(SPAIN)],
});
