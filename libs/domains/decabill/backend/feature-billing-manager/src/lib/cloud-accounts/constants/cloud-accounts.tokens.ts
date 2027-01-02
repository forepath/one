import { areaToken } from '@forepath/shared/shared/util-contributor-contract';

import type { AccountProvidersApi } from '../types/account-providers.types';
import type { AccountServiceTypesApi } from '../types/account-service-types.types';
import type { AccountServicesApi } from '../types/account-services.types';

/** What the application answers for the area. */
export const ACCOUNT_SERVICE_TYPES = areaToken<AccountServiceTypesApi>('cloud-accounts', 'service-types');
export const ACCOUNT_SERVICES = areaToken<AccountServicesApi>('cloud-accounts', 'services');
export const ACCOUNT_PROVIDERS = areaToken<AccountProvidersApi>('cloud-accounts', 'providers');
