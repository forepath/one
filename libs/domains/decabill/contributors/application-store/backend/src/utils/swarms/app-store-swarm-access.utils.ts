import type { SwarmInfo } from '@decabill/container-manager-api';
import {
  ProvisioningStatus,
  type ServiceRecord,
  isLiveAccessibleSubscriptionStatus,
} from '@forepath/decabill/backend/util-contributor-host';

import { APP_STORE_MODULE_KEY } from '../../constants/application-store.constants';
import type { SwarmServer } from '../../types/app-store-access.types';
import type { AppStoreSwarmBlocker } from '../../types/application-store.types';

export function isLive(item: ServiceRecord): boolean {
  return (
    item.provisioningStatus === ProvisioningStatus.ACTIVE &&
    !!item.providerReference?.trim() &&
    !!item.subscription &&
    isLiveAccessibleSubscriptionStatus(item.subscription.status)
  );
}

export function blockerOf(
  swarm: SwarmInfo,
  servers: ReadonlyMap<string, SwarmServer>,
  asAdmin: boolean,
): AppStoreSwarmBlocker | null {
  if (swarm.state === 'dissolving') return 'dissolving';

  // A planned swarm may hold servers that are still being set up: their add-on counts.
  const stores = swarm.nodes.flatMap(({ itemId }) => {
    const server = servers.get(itemId);

    return server?.item.subscription &&
      isLiveAccessibleSubscriptionStatus(server.item.subscription.status) &&
      server.modules.has(APP_STORE_MODULE_KEY)
      ? [server]
      : [];
  });

  if (stores.length === 0) return 'store_missing';

  return !asAdmin && stores.every(({ item }) => item.suspendedAt) ? 'suspended' : null;
}
