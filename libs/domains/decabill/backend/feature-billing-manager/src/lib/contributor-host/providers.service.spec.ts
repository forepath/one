import { ProvidersService } from './providers.service';

describe('ProvidersService', () => {
  const details = { getProvider: (id: string) => (id === 'acme' ? { displayName: 'Acme' } : undefined) };
  const modules: Record<string, object> = {
    acme: { alertRules: [{ key: 'full' }], getServerMetrics: () => undefined },
    plain: {},
  };
  const service = new ProvidersService(details as never, { get: (id: string) => modules[id] } as never);

  it('tells the name, the rules and whether there are metrics', () => {
    expect(service.find('acme')).toEqual({
      displayName: 'Acme',
      alertRules: [{ key: 'full' }],
      hasServerMetrics: true,
    });
    expect(service.find('plain')).toEqual({ displayName: 'plain', alertRules: [], hasServerMetrics: false });
    expect(service.find('unknown')).toBeNull();
  });
});
