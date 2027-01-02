import {
  buildDomainRegistrarMetadata,
  type DomainRegistrar,
  domainRegistrar,
} from '@forepath/decabill/backend/util-contributor-host';
import { accept, type ContributionHost } from '@forepath/shared/backend/util-contributors';

import { ProviderModuleRegistryService } from '../../services/provider-module-registry.service';
import { ProviderRegistryService } from '../../services/provider-registry.service';

import { createDomainRegistrarModule } from './domain-registrar.module-factory';

function registerDomainRegistrar(
  { registration, get }: ContributionHost,
  { api, credentials, currency }: DomainRegistrar,
): void {
  const { key, displayName } = registration;

  get(ProviderRegistryService).register({
    ...buildDomainRegistrarMetadata(key, displayName),
    envDefaultFields: credentials.map(({ maxLength: _maxLength, pattern: _pattern, ...field }) => field),
  });
  get(ProviderModuleRegistryService).register(
    createDomainRegistrarModule({ providerId: key, catalogCurrency: currency, api }),
  );
}

/** A registrar becomes a provider of domain plans. */
export const acceptDomainRegistrars = accept(domainRegistrar, registerDomainRegistrar, {
  settings: ({ credentials }, { displayName }) =>
    credentials.map(({ envKey, sensitive, maxLength = 128, pattern }) => ({
      key: envKey,
      category: 'providers_provisioning',
      group: displayName,
      type: sensitive ? 'secret' : 'string',
      scope: 'global',
      ...(sensitive ? {} : { maxLength }),
      ...(pattern ? { pattern } : {}),
    })),
});
