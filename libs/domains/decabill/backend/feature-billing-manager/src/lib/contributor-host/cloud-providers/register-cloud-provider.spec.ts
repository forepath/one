import { type CloudProvider, cloudProvider } from '@forepath/shared/backend/util-cloud-providers';
import { defineContributor } from '@forepath/shared/backend/util-contributors';
import { resolveProviderLocationLabel } from '@forepath/shared/backend/util-provisioning-geography';
import { RedisCacheService } from '@forepath/shared/backend/util-redis-cache';
import type { Type } from '@nestjs/common';

import { ProviderModuleRegistryService } from '../../services/provider-module-registry.service';
import { ProviderRegistryService } from '../../services/provider-registry.service';

import { buildCloudProviderMetadata } from './cloud-provider.metadata';
import { acceptCloudProviders } from './register-cloud-provider';

describe('cloud providers of contributors', () => {
  const provider = {
    client: class {},
    credentials: [
      { key: 'ACME_TOKEN', name: 'token', label: 'Token', secret: true },
      { key: 'ACME_PROJECT', name: 'project', label: 'Project', secret: false },
    ],
    currency: 'EUR',
    defaults: { location: 'x1', serverType: 't1' },
    locations: { x1: 'Example town', x2: 'Sample city' },
    planSettings: {
      network: { type: 'string', description: 'Private network', perAccount: true },
      backups: { type: 'boolean', default: false, description: 'Backups' },
    },
    growsOnly: true,
  } as unknown as CloudProvider;
  const registration = defineContributor({
    key: 'acme',
    displayName: 'Acme',
    family: 'provider',
    apiVersion: 1,
    contributes: [cloudProvider(provider)],
  });
  const providers = { register: jest.fn() };
  const modules = { register: jest.fn() };
  const services = new Map<unknown, unknown>([
    [ProviderRegistryService, providers],
    [ProviderModuleRegistryService, modules],
    [RedisCacheService, {}],
  ]);

  beforeAll(() =>
    acceptCloudProviders.register(
      { registration, get: <T>(token: Type<T> | string | symbol) => services.get(token) as T },
      provider,
    ),
  );

  it('become a provider of server plans', () => {
    const [metadata] = providers.register.mock.calls[0];

    expect(metadata).toMatchObject({
      id: 'acme',
      displayName: 'Acme',
      defaultRegion: 'x1',
      defaultServerType: 't1',
      supportsServerTypeDowngrade: false,
      accountScopedConfigKeys: ['network'],
      envDefaultFields: [
        { envKey: 'ACME_TOKEN', label: 'Token', sensitive: true },
        { envKey: 'ACME_PROJECT', label: 'Project', sensitive: false },
      ],
    });
    expect(metadata.configSchema.properties.region.enum).toEqual(['x1', 'x2']);
    expect(metadata.configSchema.properties.backups).toMatchObject({ default: false, scope: 'server' });
    expect(modules.register.mock.calls[0][0].id).toBe('acme');
  });

  it('bring names for their locations', () => {
    expect(resolveProviderLocationLabel('acme', 'x2')).toBe('Sample city');
  });

  it('have their credentials in the settings, in a group of their own', () => {
    expect(
      acceptCloudProviders
        .settings?.(provider, registration)
        .map(({ key, category, group, type }) => [key, category, group, type]),
    ).toEqual([
      ['ACME_TOKEN', 'providers_provisioning', 'Acme', 'secret'],
      ['ACME_PROJECT', 'providers_provisioning', 'Acme', 'string'],
    ]);
  });

  it('may call the place of a server a location and have one catalog for all of them', () => {
    const metadata = buildCloudProviderMetadata('acme', 'Acme', {
      ...provider,
      locationSetting: 'location',
      hasOneCatalog: true,
    });

    expect(metadata.hasRegionalCatalog).toBe(false);
    expect(metadata.configSchema).toMatchObject({
      required: ['serverType', 'location', 'service'],
      properties: { location: { description: 'Acme location' } },
    });
    expect(metadata.configSchema).not.toHaveProperty('properties.region');
  });
});
