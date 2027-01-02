import { type DomainRegistrar, domainRegistrar } from '@forepath/decabill/backend/util-contributor-host';
import { defineContributor } from '@forepath/shared/backend/util-contributors';
import type { Type } from '@nestjs/common';

import { ProviderModuleRegistryService } from '../../services/provider-module-registry.service';
import { ProviderRegistryService } from '../../services/provider-registry.service';

import { acceptDomainRegistrars } from './register-domain-registrar';

describe('registrars of contributors', () => {
  const registrar = {
    api: { listTlds: jest.fn(), listDomains: jest.fn() },
    credentials: [
      { envKey: 'ACME_USER', label: 'User', sensitive: false, type: 'string', required: true },
      {
        envKey: 'ACME_ACCOUNT',
        label: 'Account',
        sensitive: false,
        type: 'string',
        required: true,
        maxLength: 32,
        pattern: '^[0-9]+$',
      },
      { envKey: 'ACME_KEY', label: 'Key', sensitive: true, type: 'string', required: true },
    ],
    currency: 'USD',
  } as unknown as DomainRegistrar;
  const registration = defineContributor({
    key: 'acme-domains',
    displayName: 'Acme',
    family: 'provider',
    apiVersion: 1,
    contributes: [domainRegistrar(registrar)],
  });

  it('become a provider of domain plans', () => {
    const providers = { register: jest.fn() };
    const modules = { register: jest.fn() };
    const services = new Map<unknown, unknown>([
      [ProviderRegistryService, providers],
      [ProviderModuleRegistryService, modules],
    ]);

    acceptDomainRegistrars.register(
      { registration, get: <T>(token: Type<T> | string | symbol) => services.get(token) as T },
      registrar,
    );

    expect(providers.register.mock.calls[0][0]).toMatchObject({
      id: 'acme-domains',
      displayName: 'Acme',
    });
    expect(providers.register.mock.calls[0][0].envDefaultFields).toEqual([
      registrar.credentials[0],
      { envKey: 'ACME_ACCOUNT', label: 'Account', sensitive: false, type: 'string', required: true },
      registrar.credentials[2],
    ]);
    expect(modules.register.mock.calls[0][0]).toMatchObject({
      id: 'acme-domains',
      catalogCurrency: 'USD',
      domains: registrar.api,
    });
  });

  it('have their credentials in the settings', () => {
    expect(
      acceptDomainRegistrars
        .settings?.(registrar, registration)
        .map(({ key, type, maxLength, pattern }) => [key, type, maxLength, pattern]),
    ).toEqual([
      ['ACME_USER', 'string', 128, undefined],
      ['ACME_ACCOUNT', 'string', 32, '^[0-9]+$'],
      ['ACME_KEY', 'secret', undefined, undefined],
    ]);
  });
});
