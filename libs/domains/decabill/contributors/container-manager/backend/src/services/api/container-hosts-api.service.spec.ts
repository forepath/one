import { ContainerHostsApiService } from './container-hosts-api.service';

describe('ContainerHostsApiService', () => {
  const target = { subscriptionId: 'sub-1', itemId: 'item-1', item: { id: 'item-1' }, ownerUserId: 'user-1' };
  const access = { resolveModuleTarget: jest.fn().mockResolvedValue(target) };
  const host = { runOnHost: jest.fn().mockResolvedValue({ code: 0, stdout: '', stderr: '' }) };
  const resources = { listResources: jest.fn() };
  const api = new ContainerHostsApiService(access as never, host as never, resources as never);

  beforeEach(() => jest.clearAllMocks());

  it('runs commands on the server of a target, a minute at most unless another time is given', async () => {
    await expect(api.getTarget('sub-1', 'item-1')).resolves.toBe(target);
    await api.exec(target, 'true');
    await api.exec(target, 'sleep 5', { timeoutMs: 5_000, input: 'secret' });

    expect(host.runOnHost.mock.calls).toEqual([
      [target.item, 'true', 60_000, 60_000, undefined],
      [target.item, 'sleep 5', 5_000, 60_000, 'secret'],
    ]);
  });

  it('reads what is on a server without asking whose it is', async () => {
    resources.listResources.mockResolvedValue({
      networks: [{ name: 'bridge' }],
      host: { cpus: 4 },
      composeProjects: [],
      volumes: [{ name: 'data', containerIds: [] }],
      containers: [],
    });

    await expect(api.getOverview(target)).resolves.toEqual({ networks: [{ name: 'bridge' }], host: { cpus: 4 } });
    await expect(api.getInventory('sub-1', 'item-1')).resolves.toEqual({
      projects: [],
      volumes: [{ name: 'data', inUse: false }],
      swarmServices: [],
    });
    expect(resources.listResources).toHaveBeenLastCalledWith('sub-1', 'item-1', { asAdmin: true });
  });

  it('runs work of jobs', () => {
    expect(api.inBackground(() => 'done')).toBe('done');
  });
});
