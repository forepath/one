import type { CloudServerStatus } from '@forepath/shared/backend/util-cloud-providers';

import type { VultrInstance } from '../types/vultr.types';

/** Vultr spreads the state over three fields; an installation or a move counts more than the power. */
export function mapStatus(instance: VultrInstance): CloudServerStatus {
  if (instance.status === 'pending' || instance.server_status === 'installingbooting') {
    return 'initializing';
  }

  if (instance.server_status === 'locked') {
    return 'migrating';
  }

  if (instance.power_status === 'running') {
    return 'running';
  }

  return instance.power_status === 'stopped' ? 'off' : 'unknown';
}
