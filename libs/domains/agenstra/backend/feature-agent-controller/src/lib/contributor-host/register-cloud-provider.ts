import {
  type CloudProvider,
  cloudCredentialSettings,
  cloudProvider,
} from '@forepath/shared/backend/util-cloud-providers';
import { accept, type ContributionHost } from '@forepath/shared/backend/util-contributors';
import { registerProviderLocationLabels } from '@forepath/shared/backend/util-provisioning-geography';
import { RedisCacheService } from '@forepath/shared/backend/util-redis-cache';

import { CloudServerProvider } from '../providers/provisioning/cloud-server.provider';
import { ProvisioningProviderFactory } from '../providers/provisioning-provider.factory';

function registerCloudProvider({ registration, get }: ContributionHost, provider: CloudProvider): void {
  const { key, displayName } = registration;
  const factory = get(ProvisioningProviderFactory);

  registerProviderLocationLabels(key, provider.locations);

  // A package from DYNAMIC_PROVISIONING_PROVIDERS may replace a built-in cloud.
  if (!factory.hasProvider(key)) {
    factory.registerProvider(new CloudServerProvider({ key, displayName, provider }, get(RedisCacheService)));
  }
}

/** A cloud becomes a place for new workspaces. */
export const acceptCloudProviders = accept(cloudProvider, registerCloudProvider, {
  settings: (provider) => cloudCredentialSettings(provider, { category: 'provisioning' }),
});
