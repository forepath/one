import { contributorApi } from '@forepath/shared/shared/util-contributor-contract';

import type { NetworkManagerApi } from './network-manager.api';

export const NETWORK_MANAGER_API = contributorApi<NetworkManagerApi>('network-manager');
export type { NetworkManagerApi } from './network-manager.api';
export * from './constants/network-firewall-rule.constants';
export * from './constants/network-manager-extensions.constants';
export * from './constants/network-manager.constants';
export * from './types/network-extensions.types';
export * from './types/network-firewall-rule.types';
export * from './types/network-host-state.types';
export * from './types/network-owned-change.types';
export * from './types/network-validation.types';
export * from './utils/network-addresses.utils';
export * from './utils/network-rules.utils';
