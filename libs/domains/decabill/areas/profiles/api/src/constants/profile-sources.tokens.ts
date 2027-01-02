import { areaToken, extensionPoint } from '@forepath/shared/shared/util-contributor-contract';

import type { ProfileContribution, ProfileContributionsApi } from '../types/profile-contribution.types';
import type {
  AccountNumbersApi,
  AccountSecurityApi,
  CustomerChannelsApi,
  EmployeeRatesApi,
  OfferCountsApi,
  ProfileDefaultsApi,
  ReferenceFilesApi,
} from '../types/profile-sources.types';

/** For areas and contributors: `contributes: [PROFILE_CONTRIBUTIONS(InvoicesOfProfiles)]`. */
export const PROFILE_CONTRIBUTIONS = extensionPoint<ProfileContribution>('profiles', 'contributions');

/** The same from the application, for everything that is not an area yet. */
export const PROFILE_CONTRIBUTION_SOURCE = areaToken<ProfileContributionsApi>('profiles', 'contribution-source');

/** What the application answers for the area. */
export const OFFER_COUNTS = areaToken<OfferCountsApi>('profiles', 'offer-counts');
export const CUSTOMER_CHANNELS = areaToken<CustomerChannelsApi>('profiles', 'customer-channels');
export const ACCOUNT_NUMBERS = areaToken<AccountNumbersApi>('profiles', 'account-numbers');
export const EMPLOYEE_RATES = areaToken<EmployeeRatesApi>('profiles', 'employee-rates');
export const REFERENCE_FILES = areaToken<ReferenceFilesApi>('profiles', 'reference-files');
export const ACCOUNT_SECURITY = areaToken<AccountSecurityApi>('profiles', 'account-security');
export const PROFILE_DEFAULTS = areaToken<ProfileDefaultsApi>('profiles', 'defaults');
