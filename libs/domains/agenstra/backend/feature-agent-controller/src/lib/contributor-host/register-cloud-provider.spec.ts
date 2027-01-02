import { type CloudProvider, cloudProvider } from '@forepath/shared/backend/util-cloud-providers';
import { defineContributor } from '@forepath/shared/backend/util-contributors';
import { resolveProviderLocationLabel } from '@forepath/shared/backend/util-provisioning-geography';

import { ProvisioningProviderFactory } from '../providers/provisioning-provider.factory';

import { checkControllerRegistrations } from './agenstra-controller-application';
import { acceptCloudProviders } from './register-cloud-provider';

const provider = {
  client: class {},
  credentials: [
    { key: 'ACME_TOKEN', name: 'token', label: 'Token', secret: true },
    { key: 'ACME_PROJECT', name: 'project', label: 'Project', maxLength: 64 },
  ],
  currency: 'EUR',
  defaults: { location: 'x1', serverType: 't' },
  locations: { x1: 'Example town' },
} as unknown as CloudProvider;
const registration = defineContributor({
  key: 'acme',
  displayName: 'Acme',
  family: 'provider',
  apiVersion: 1,
  contributes: [cloudProvider(provider)],
});

describe('cloud providers of contributors', () => {
  const factory = new ProvisioningProviderFactory();
  const host = { registration, get: () => factory as never };

  it('become a place for new workspaces', () => {
    acceptCloudProviders.register(host, provider);

    expect(factory.getProvider('acme').getDisplayName()).toBe('Acme');
    expect(factory.isProviderConfigured('acme')).toBe(false);
    expect(resolveProviderLocationLabel('acme', 'x1')).toBe('Example town');
  });

  it('leave a provider of an installed package in place', () => {
    const installed = factory.getProvider('acme');

    acceptCloudProviders.register(host, provider);

    expect(factory.getProvider('acme')).toBe(installed);
  });

  it('have their credentials in the settings', () => {
    const { settings } = checkControllerRegistrations([registration]);

    expect(settings.map(({ key, category, type, maxLength }) => [key, category, type, maxLength])).toEqual([
      ['ACME_TOKEN', 'provisioning', 'secret', undefined],
      ['ACME_PROJECT', 'provisioning', 'string', 64],
    ]);
  });
});
