import type { BindingsDraft } from '../../types/app-store-planning.types';

import { AppStorePortBindingsService } from './app-store-port-bindings.service';

const port = {
  name: 'api',
  target: 8080,
  protocol: 'tcp',
  modes: ['private', 'localhost', 'address', 'public'],
  default: 'localhost',
};

describe('AppStorePortBindingsService', () => {
  const claims = { listClaimsOfOthers: jest.fn(async (): Promise<object[]> => []) };
  const ports = new AppStorePortBindingsService(claims as never);
  const draft = (more: object = {}): BindingsDraft =>
    ({
      manifest: { ports: [port] },
      request: {},
      service: { item: { id: 'item' } },
      role: 'app',
      others: [],
      host: async () => ({ addresses: [{ address: '203.0.113.5', kind: 'public' }] }),
      bindings: { ports: {}, http: {}, dependencies: {}, networks: [] },
      issues: [],
      ...more,
    }) as never;
  const wants = (api: object) => ({ request: { ports: { api } } });
  const refusal = async (more: object) => {
    const refused = draft(more);

    await ports.addPorts(refused);

    return refused.issues[0]?.message;
  };

  beforeEach(() => claims.listClaimsOfOthers.mockResolvedValue([]));

  it('publishes a port as the template says', async () => {
    const plain = draft();

    await ports.addPorts(plain);
    expect(plain.bindings.ports['api']).toEqual({
      mode: 'localhost',
      hostPort: 8080,
      address: '',
      protocol: 'tcp',
      count: 1,
    });
  });

  it('stays private in a swarm, where the Containers add-on checks the ports', async () => {
    const inSwarm = draft({ swarm: {} });

    claims.listClaimsOfOthers.mockClear();
    await ports.addPorts(inSwarm);

    expect(inSwarm.bindings.ports['api']).toMatchObject({ mode: 'private', hostPort: null });
    expect(claims.listClaimsOfOthers).not.toHaveBeenCalled();
  });

  it('refuses reserved, taken and impossible ports', async () => {
    const used = { bindings: { ports: { a: { mode: 'public', hostPort: 8080, address: '', protocol: 'tcp' } } } };

    await expect(refusal(wants({ mode: 'public', hostPort: 443 }))).resolves.toContain('port 443 is reserved');
    await expect(refusal(wants({ mode: 'public', hostPort: 70000 }))).resolves.toContain('between 1 and 65535');
    await expect(refusal({ others: [{ name: 'shop', ...used }] })).resolves.toBe('host port 8080 is used by shop');

    claims.listClaimsOfOthers.mockResolvedValue([{ protocol: 'tcp', from: 8080, to: 8080, label: 'a tunnel' }]);
    await expect(refusal({})).resolves.toBe('host port 8080 is used by a tunnel');
  });

  it('accepts only addresses of the server', async () => {
    const good = draft(wants({ mode: 'address', address: '203.0.113.5' }));

    await ports.addPorts(good);
    expect(good.bindings.ports['api']).toMatchObject({ mode: 'address', address: '203.0.113.5' });
    await expect(refusal(wants({ mode: 'address' }))).resolves.toBe('choose the address to publish on');
    await expect(refusal(wants({ mode: 'address', address: '203.0.113.9' }))).resolves.toContain(
      'is not an address of the server',
    );
    await expect(
      refusal({ ...wants({ mode: 'address', address: '203.0.113.5' }), host: async () => ({ addresses: null }) }),
    ).resolves.toContain('could not be read');
  });
});
