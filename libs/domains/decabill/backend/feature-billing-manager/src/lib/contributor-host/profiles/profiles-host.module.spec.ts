import {
  ACCOUNT_NUMBERS,
  ACCOUNT_SECURITY,
  CUSTOMER_CHANNELS,
  EMPLOYEE_RATES,
  OFFER_COUNTS,
  PROFILE_CONTRIBUTION_SOURCE,
  PROFILE_DEFAULTS,
  REFERENCE_FILES,
} from '@decabill/profiles-api';
import { BUYER_PROFILES, VAT_ID_JOBS } from '@decabill/tax-currency-api';
import { CUSTOMER_LANGUAGES } from '@forepath/decabill/backend/util-contributor-host';
import { MODULE_METADATA } from '@nestjs/common/constants';

import { ProfilesHostModule } from './profiles-host.module';

describe('ProfilesHostModule', () => {
  it('only offers what the area profiles needs, and what others need from it', () => {
    expect(Reflect.getMetadata(MODULE_METADATA.EXPORTS, ProfilesHostModule)).toEqual([
      PROFILE_CONTRIBUTION_SOURCE,
      OFFER_COUNTS,
      CUSTOMER_CHANNELS,
      ACCOUNT_NUMBERS,
      EMPLOYEE_RATES,
      REFERENCE_FILES,
      ACCOUNT_SECURITY,
      PROFILE_DEFAULTS,
      BUYER_PROFILES,
      VAT_ID_JOBS,
      CUSTOMER_LANGUAGES,
    ]);
  });
});
