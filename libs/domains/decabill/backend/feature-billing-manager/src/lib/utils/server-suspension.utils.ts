import type { ProviderSuspensionState } from '../services/provider-module-registry.service';

import type { ProvisioningCredentials } from './provider-env-defaults.utils';
import type { ServerInfo } from './provisioning.utils';

/**
 * Raw provider statuses of a server that is (or is about to be) powered on. Hetzner: `running`, `starting`,
 * `initializing`, `rebuilding`, `migrating`; DigitalOcean: `active`, `new`.
 */
const POWERED_ON_STATUSES = new Set([
  'running',
  'starting',
  'initializing',
  'rebuilding',
  'migrating',
  'active',
  'new',
]);

export function isServerPoweredOn(status: string | null | undefined): boolean {
  return POWERED_ON_STATUSES.has((status ?? '').trim().toLowerCase());
}

interface PowerHooks {
  getServerInfo(serverId: string, credentials?: ProvisioningCredentials): Promise<ServerInfo | null>;
  stopServer(serverId: string, credentials?: ProvisioningCredentials): Promise<void>;
  startServer(serverId: string, credentials?: ProvisioningCredentials): Promise<void>;
}

/**
 * Suspend / unsuspend hooks for server providers: suspend powers the server off (when it is on) and remembers whether
 * it was running; unsuspend powers it on again only when it was running before.
 */
export function createPowerStateSuspensionHooks(hooks: PowerHooks): {
  suspendServer(serverId: string, credentials?: ProvisioningCredentials): Promise<ProviderSuspensionState>;
  unsuspendServer(
    serverId: string,
    state: ProviderSuspensionState,
    credentials?: ProvisioningCredentials,
  ): Promise<void>;
} {
  return {
    suspendServer: async (serverId, credentials) => {
      const info = await hooks.getServerInfo(serverId, credentials);
      const previousStatus = info?.status ?? null;
      const wasRunning = isServerPoweredOn(previousStatus);

      if (wasRunning) {
        await hooks.stopServer(serverId, credentials);
      }

      return { wasRunning, previousStatus };
    },
    unsuspendServer: async (serverId, state, credentials) => {
      if (state?.wasRunning !== true) {
        return;
      }

      const info = await hooks.getServerInfo(serverId, credentials);

      if (!isServerPoweredOn(info?.status)) {
        await hooks.startServer(serverId, credentials);
      }
    },
  };
}
