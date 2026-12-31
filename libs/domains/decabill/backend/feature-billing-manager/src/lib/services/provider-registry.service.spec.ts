import { ProviderRegistryService } from './provider-registry.service';

describe('ProviderRegistryService', () => {
  let service: ProviderRegistryService;

  beforeEach(() => {
    service = new ProviderRegistryService();
  });

  it('should return empty array when no providers registered', () => {
    expect(service.getProviders()).toEqual([]);
  });

  it('should return registered providers', () => {
    service.register({ id: 'hetzner', displayName: 'Hetzner Cloud', configSchema: { required: ['location'] } });
    expect(service.getProviders()).toEqual([
      {
        id: 'hetzner',
        displayName: 'Hetzner Cloud',
        serviceKind: 'server',
        configSchema: { required: ['location'] },
        supportsAddons: false,
        supportsServerTypeUpgrade: false,
        supportsServerTypeDowngrade: false,
        supportsRemoteUserData: false,
        supportsNodeAgent: false,
        supportsOsImageSelection: false,
      },
    ]);
  });

  it('should return provider with configSchema containing enum for pre-defined values', () => {
    const configSchema = {
      required: ['serverType', 'location'],
      properties: {
        serverType: { type: 'string', description: 'Server type', enum: ['cax11', 'cpx11'] },
        location: { type: 'string', description: 'Location', enum: ['fsn1', 'nbg1'] },
      },
    };

    service.register({ id: 'hetzner', displayName: 'Hetzner Cloud', configSchema });
    const providers = service.getProviders();

    expect(providers).toHaveLength(1);
    expect(providers[0].configSchema).toEqual(configSchema);
    expect(providers[0].supportsAddons).toBe(false);
    const props = (providers[0].configSchema as { properties?: Record<string, unknown> })?.properties ?? {};

    expect((props.serverType as { enum?: string[] })?.enum).toEqual(['cax11', 'cpx11']);
    expect((props.location as { enum?: string[] })?.enum).toEqual(['fsn1', 'nbg1']);
  });

  it('should overwrite when registering same id twice', () => {
    service.register({ id: 'hetzner', displayName: 'Hetzner Cloud' });
    service.register({ id: 'hetzner', displayName: 'Hetzner Cloud v2' });
    expect(service.getProviders()).toEqual([
      {
        id: 'hetzner',
        displayName: 'Hetzner Cloud v2',
        serviceKind: 'server',
        supportsAddons: false,
        supportsServerTypeUpgrade: false,
        supportsServerTypeDowngrade: false,
        supportsRemoteUserData: false,
        supportsNodeAgent: false,
        supportsOsImageSelection: false,
      },
    ]);
  });

  it('defaults supportsAddons to false and opts in when true', () => {
    service.register({ id: 'legacy', displayName: 'Legacy' });
    service.register({ id: 'hetzner', displayName: 'Hetzner', supportsAddons: true });
    expect(service.getProvider('legacy')?.supportsAddons).toBe(false);
    expect(service.getProvider('hetzner')?.supportsAddons).toBe(true);
  });

  it('defaults server type upgrade/downgrade to false and opts in when true', () => {
    service.register({ id: 'legacy', displayName: 'Legacy' });
    service.register({
      id: 'hetzner',
      displayName: 'Hetzner',
      supportsServerTypeUpgrade: true,
      supportsServerTypeDowngrade: true,
    });
    expect(service.getProvider('legacy')?.supportsServerTypeUpgrade).toBe(false);
    expect(service.getProvider('legacy')?.supportsServerTypeDowngrade).toBe(false);
    expect(service.getProvider('hetzner')?.supportsServerTypeUpgrade).toBe(true);
    expect(service.getProvider('hetzner')?.supportsServerTypeDowngrade).toBe(true);
  });

  it('defaults remote user data delivery to false (fail closed) and opts in when true', () => {
    service.register({ id: 'plugin', displayName: 'Plugin' });
    service.register({ id: 'plugin-truthy', displayName: 'Plugin', supportsRemoteUserData: 'yes' as never });
    service.register({ id: 'hetzner', displayName: 'Hetzner', supportsRemoteUserData: true });

    expect(service.getProvider('plugin')?.supportsRemoteUserData).toBe(false);
    expect(service.getProvider('plugin-truthy')?.supportsRemoteUserData).toBe(false);
    expect(service.getProvider('hetzner')?.supportsRemoteUserData).toBe(true);
    // Agent support is fail-closed in the same way.
    service.register({ id: 'agent-plugin', displayName: 'Agent', supportsNodeAgent: 'yes' as never });
    service.register({ id: 'agent', displayName: 'Agent', supportsNodeAgent: true });
    expect(service.getProvider('agent-plugin')?.supportsNodeAgent).toBe(false);
    expect(service.getProvider('agent')?.supportsNodeAgent).toBe(true);
  });

  it('hasProvider returns false for unregistered id', () => {
    expect(service.hasProvider('unknown')).toBe(false);
  });

  it('hasProvider returns true after register', () => {
    service.register({ id: 'hetzner', displayName: 'Hetzner Cloud' });
    expect(service.hasProvider('hetzner')).toBe(true);
  });
});
