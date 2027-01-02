import type { BuyerProfilesApi, VatIdJobsApi } from '@decabill/tax-currency-api';
import { areaApi, consoleOffer } from '@forepath/shared/shared/util-contributor-contract';

import type {
  CustomerCurrenciesApi,
  CustomerEmailLanguagesApi,
  CustomerReferencesApi,
  CustomersApi,
  EmployeesApi,
  ReferenceLookupApi,
  SuppliersApi,
  TrustScoresApi,
} from './profiles.api';
import type {
  OwnCustomerApi,
  OwnEmployeeApi,
  ProfileDirectoryApi,
  ReferenceRegistryApi,
} from './types/profiles-console.types';

/** On the server, inject those with a transaction as `CustomersApi<EntityManager>`. */
export const CUSTOMERS = areaApi<CustomersApi>('profiles', 1, 'customers');
export const CUSTOMER_CURRENCIES = areaApi<CustomerCurrenciesApi>('profiles', 1, 'customer-currencies');
export const SUPPLIERS = areaApi<SuppliersApi>('profiles', 1, 'suppliers');
export const EMPLOYEES = areaApi<EmployeesApi>('profiles', 1, 'employees');
export const CUSTOMER_REFERENCES = areaApi<CustomerReferencesApi>('profiles', 1, 'customer-references');
export const REFERENCE_LOOKUP = areaApi<ReferenceLookupApi>('profiles', 1, 'reference-lookup');
export const TRUST_SCORES = areaApi<TrustScoresApi>('profiles', 1, 'trust-scores');

/** The application passes these on to those who ask for them: the area for taxes, and contributors. */
export const CUSTOMER_TAX_PROFILES = areaApi<BuyerProfilesApi>('profiles', 1, 'customer-tax-profiles');
export const CUSTOMER_VAT_ID_JOBS = areaApi<VatIdJobsApi>('profiles', 1, 'customer-vat-id-jobs');
export const CUSTOMER_EMAIL_LANGUAGES = areaApi<CustomerEmailLanguagesApi>('profiles', 1, 'customer-email-languages');

/** In the console: `inject(offeredToken(OWN_CUSTOMER))`. */
export const OWN_CUSTOMER = consoleOffer<OwnCustomerApi>('profiles', 'own-customer');
export const OWN_EMPLOYEE = consoleOffer<OwnEmployeeApi>('profiles', 'own-employee');
export const PROFILE_DIRECTORY = consoleOffer<ProfileDirectoryApi>('profiles', 'directory');
export const REFERENCE_REGISTRY = consoleOffer<ReferenceRegistryApi>('profiles', 'reference-registry');

export * from './profiles.api';
export * from './constants/customer-reference.constants';
export * from './constants/customer-type.constants';
export * from './constants/profile-sources.tokens';
export * from './constants/profiles.constants';
export * from './constants/trust-score.constants';
export * from './types/account-security.types';
export * from './types/customer-currency.types';
export * from './types/customer-reference.types';
export * from './types/customer-references-form.types';
export * from './types/postal-recipient.types';
export * from './types/profile-contribution.types';
export * from './types/profile-overview.types';
export * from './types/profile-records.types';
export * from './types/profile-responses.types';
export * from './types/profile-sources.types';
export * from './types/profiles-console.types';
export * from './types/trust-score.types';
export * from './utils/customer-reference.utils';
export * from './utils/customer-references-form.utils';
export * from './utils/payment-method.utils';
export * from './utils/postal-recipient.utils';
export * from './utils/profile-names.utils';
