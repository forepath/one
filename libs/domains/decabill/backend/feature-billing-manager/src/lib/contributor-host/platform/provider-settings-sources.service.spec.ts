import { ProviderSettingsSourcesService } from './provider-settings-sources.service';

describe('ProviderSettingsSourcesService', () => {
  const settingsOf = (key: string) => [{ key, type: 'secret' as const }];
  const provider = (name: string) => ({ getDisplayName: () => name, settings: settingsOf(name.toUpperCase()) });
  const platform = { register: jest.fn() };
  const service = new ProviderSettingsSourcesService(
    platform,
    { list: () => [provider('dns')] } as never,
    { getRegisteredTypes: () => ['stripe'], getProcessor: () => provider('pay') } as never,
    { list: () => [provider('post')] } as never,
    {
      getRegisteredTypes: () => ['a', 'gone'],
      findProvider: (type: string) => (type === 'a' ? provider('collect') : undefined),
    } as never,
    { list: () => [{ id: 'cloud', settings: settingsOf('CLOUD') }, { id: 'plain' }] } as never,
    { getProvider: (id: string) => (id === 'cloud' ? { displayName: 'Cloud' } : undefined) } as never,
    { list: () => [{ key: 'acme', displayName: 'Acme', settings: settingsOf('ACME') }] } as never,
  );

  it('hands over the settings of every kind of provider in this order', async () => {
    await service.onApplicationBootstrap();

    const [sources, knownKeys] = platform.register.mock.calls[0];

    expect(sources).toEqual([
      { kind: 'dns', group: 'dns', settings: settingsOf('DNS') },
      { kind: 'payment', group: 'pay', settings: settingsOf('PAY') },
      { kind: 'postal', group: 'post', settings: settingsOf('POST') },
      { kind: 'collection', group: 'collect', settings: settingsOf('COLLECT') },
      { kind: 'provisioning', group: 'Cloud', settings: settingsOf('CLOUD') },
      { kind: 'provisioning', group: 'plain', settings: undefined },
      { kind: 'addon', group: 'Acme', moduleKey: 'acme', settings: settingsOf('ACME') },
    ]);
    expect(knownKeys).toContain('LETS_ENCRYPT_EMAIL');
  });
});
