import { accountingCountry, defineDecabillContributor } from '@forepath/decabill/backend/util-contributor-host';

import { BELGIUM } from './constants/belgium.constants';

export default defineDecabillContributor({
  key: 'accounting-be',
  family: 'provider',
  displayName: 'Accounting for Belgium',
  apiVersion: 1,
  contributes: [accountingCountry(BELGIUM)],
});
