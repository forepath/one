import { PROVISIONING } from '@agenstra/provisioning-api';
import type { FactoryProvider } from '@nestjs/common';

import { INSTALLED_PROVIDERS } from './constants/installed-providers.tokens';
import { PROVISIONING_SETTINGS } from './constants/provisioning.settings';
import area from './provisioning.area';
import { ServerProvidersService } from './services/server-providers.service';
import { createProvider } from './testing/provisioning-provider.testing';

describe('provisioning area', () => {
  it('only offers other code to add clouds', () => {
    expect(area.key).toBe('provisioning');
    expect(area.provides?.map(({ token }) => token)).toEqual([PROVISIONING]);
  });

  it('loads the packages of the operator', async () => {
    const { useFactory } = area.providers?.find(
      (provider) => 'provide' in provider && provider.provide === INSTALLED_PROVIDERS,
    ) as FactoryProvider<Promise<ServerProvidersService>>;
    const installed = createProvider({ type: 'installed' });
    const loadInstances = jest.fn(async () => [installed]);
    const providers = await useFactory(new ServerProvidersService({} as never), { loadInstances });

    expect(providers.findByType('installed')).toBe(installed);
    expect(loadInstances).toHaveBeenCalledWith('DYNAMIC_PROVISIONING_PROVIDERS', 'critical', { failFast: undefined });
  });

  it('leaves the credentials of the clouds to the contributors', () => {
    expect(PROVISIONING_SETTINGS.definitions).toEqual([]);
    expect(PROVISIONING_SETTINGS.variables.map(({ env }) => env)).toEqual([
      'OIDC_ISSUER',
      'DYNAMIC_PROVISIONING_PROVIDERS',
    ]);
  });
});
