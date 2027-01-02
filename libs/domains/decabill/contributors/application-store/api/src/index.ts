import { contributorApi } from '@forepath/shared/shared/util-contributor-contract';

import type { ApplicationStoreApi } from './application-store.api';

export const APPLICATION_STORE_API = contributorApi<ApplicationStoreApi>('application-store');
export type { ApplicationStoreApi } from './application-store.api';
export * from './types/application-store-api.types';
