import { PROVISIONING, type ProvisioningApi } from '@agenstra/provisioning-api';
import {
  type CloudProvider,
  cloudCredentialSettings,
  cloudProvider,
} from '@forepath/shared/backend/util-cloud-providers';
import { accept, type ContributionHost } from '@forepath/shared/backend/util-contributors';

function registerCloudProvider({ registration, get }: ContributionHost, provider: CloudProvider): void {
  get<ProvisioningApi<CloudProvider>>(PROVISIONING).addCloud(registration.key, registration.displayName, provider);
}

/** A cloud becomes a place for new workspaces. */
export const acceptCloudProviders = accept(cloudProvider, registerCloudProvider, {
  settings: (provider) => cloudCredentialSettings(provider, { category: 'provisioning' }),
});
