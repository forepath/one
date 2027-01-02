import { ProviderSettingsService } from './provider-settings.service';

describe('ProviderSettingsService', () => {
  const settings = { refresh: jest.fn(), addDefinitions: jest.fn().mockResolvedValue(['EXAMPLE_TOKEN']) };
  const service = new ProviderSettingsService(settings);
  const source = (key: string) => ({
    kind: 'dns',
    group: 'Example',
    settings: [{ key, type: 'secret' as const }],
  });

  beforeEach(() => settings.addDefinitions.mockClear());

  it('adds what providers declare', async () => {
    await service.register([source('EXAMPLE_TOKEN')], []);

    expect(settings.addDefinitions).toHaveBeenCalledWith([
      { key: 'EXAMPLE_TOKEN', category: 'providers_dns', type: 'secret', scope: 'tenant', group: 'Example' },
    ]);
  });

  it('leaves known and reserved keys alone', async () => {
    await service.register([source('EXAMPLE_TOKEN'), source('ENCRYPTION_KEY')], ['EXAMPLE_TOKEN']);

    expect(settings.addDefinitions).not.toHaveBeenCalled();
  });
});
