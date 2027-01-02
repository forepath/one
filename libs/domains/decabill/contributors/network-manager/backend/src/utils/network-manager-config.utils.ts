import {
  DEFAULT_NETWORK_ROLLBACK_SECONDS,
  MAX_NETWORK_ROLLBACK_SECONDS,
  MIN_NETWORK_ROLLBACK_SECONDS,
  NETWORK_MANAGER_CONFIG_CUSTOMER_ACCESS,
  NETWORK_MANAGER_CONFIG_ROLLBACK_SECONDS,
  NETWORK_MANAGER_CONFIG_UNINSTALL_ON_DEACTIVATION,
} from '../constants/network-manager.constants';
import type { NetworkManagerAddonConfig } from '../types/network-manager.types';

export function resolveNetworkManagerConfig(
  defaults: Record<string, string> | null | undefined,
): NetworkManagerAddonConfig {
  const values = defaults ?? {};
  const access = values[NETWORK_MANAGER_CONFIG_CUSTOMER_ACCESS]?.trim().toLowerCase();
  const seconds = Number.parseInt(values[NETWORK_MANAGER_CONFIG_ROLLBACK_SECONDS] ?? '', 10);

  return {
    customerAccess: access === 'read' ? 'read' : 'write',
    rollbackSeconds: Number.isFinite(seconds)
      ? Math.min(MAX_NETWORK_ROLLBACK_SECONDS, Math.max(MIN_NETWORK_ROLLBACK_SECONDS, seconds))
      : DEFAULT_NETWORK_ROLLBACK_SECONDS,
    uninstallOnDeactivation: ['true', '1', 'yes'].includes(
      values[NETWORK_MANAGER_CONFIG_UNINSTALL_ON_DEACTIVATION]?.trim().toLowerCase() ?? '',
    ),
  };
}
