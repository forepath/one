import { accountingCountry, defineDecabillContributor } from '@forepath/decabill/backend/util-contributor-host';

import { FRANCE } from './constants/france.constants';

export default defineDecabillContributor({
  key: 'accounting-fr',
  family: 'provider',
  displayName: 'Accounting for France',
  apiVersion: 1,
  contributes: [accountingCountry(FRANCE)],
});
