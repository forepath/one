import {
  type CloudProvider,
  cloudCredentialSettings,
  cloudProvider,
} from '@forepath/shared/backend/util-cloud-providers';
import { accept, type ContributionHost } from '@forepath/shared/backend/util-contributors';
import { registerProviderLocationLabels } from '@forepath/shared/backend/util-provisioning-geography';
import { RedisCacheService } from '@forepath/shared/backend/util-redis-cache';

import { ProviderModuleRegistryService } from '../../services/provider-module-registry.service';
import { ProviderRegistryService } from '../../services/provider-registry.service';
import { SshExecutorService } from '../../services/ssh-executor.service';

import { buildCloudProviderMetadata } from './cloud-provider.metadata';
import { createCloudProviderModule } from './cloud-provider.module-factory';
import { haltGuest } from './halt-guest.utils';

function registerCloudProvider({ registration, get }: ContributionHost, provider: CloudProvider): void {
  const { key, displayName } = registration;

  registerProviderLocationLabels(key, provider.locations);
  get(ProviderRegistryService).register(buildCloudProviderMetadata(key, displayName, provider));
  get(ProviderModuleRegistryService).register(
    createCloudProviderModule({
      providerId: key,
      displayName,
      provider,
      redisCache: get(RedisCacheService),
      haltGuest: (publicIp, sshPrivateKey) => haltGuest(get(SshExecutorService), publicIp, sshPrivateKey),
    }),
  );
}

/** A cloud becomes a provider of plans, with prices, charts and server actions. */
export const acceptCloudProviders = accept(cloudProvider, registerCloudProvider, {
  settings: (provider, { displayName }) =>
    cloudCredentialSettings(provider, { category: 'providers_provisioning', group: displayName }),
});
