import { accountingCountry, defineDecabillContributor } from '@forepath/decabill/backend/util-contributor-host';

import { AUSTRIA } from './constants/austria.constants';

export default defineDecabillContributor({
  key: 'accounting-at',
  family: 'provider',
  displayName: 'Accounting for Austria',
  apiVersion: 1,
  contributes: [accountingCountry(AUSTRIA)],
});
