import { areaApi } from '@forepath/shared/shared/util-contributor-contract';

import type { ProvisioningApi } from './provisioning.api';

/** On the server, inject it as `ProvisioningApi<CloudProvider>`. */
export const PROVISIONING = areaApi<ProvisioningApi>('provisioning');

export type * from './provisioning.api';
export * from './constants/provisioning-events.constants';
export * from './constants/provisioning-hooks.tokens';
export * from './constants/provisioning-notices.constants';
export type * from './types/provisioned-server.types';
export type * from './types/provisioning-events.types';
export type * from './types/provisioning-hooks.types';
export type * from './types/server-catalog.types';
