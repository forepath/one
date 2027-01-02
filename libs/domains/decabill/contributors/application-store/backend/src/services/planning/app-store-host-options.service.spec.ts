import { AppStoreHostOptionsService } from './app-store-host-options.service';

const service = (networkManager = true) =>
  ({ subscription: { id: 'sub' }, item: { id: 'item' }, modules: { networkManager } }) as never;

describe('AppStoreHostOptionsService', () => {
  const setup = () => {
    const hosts = {
      getTarget: jest.fn(async () => 'target'),
      getOverview: jest.fn(async () => ({
        networks: [],
        host: { cpus: 4, memoryBytes: 8, limitedMemoryBytes: 2, version: '28' },
      })),
    };
    const network = { listBindableAddresses: jest.fn(async () => []) };

    return { hosts, network, options: new AppStoreHostOptionsService({ hosts } as never, network as never) };
  };

  it('reads addresses, networks and resources of the server', async () => {
    const { network, options } = setup();

    await expect(options.load(service())).resolves.toEqual({
      addresses: [],
      networks: [],
      resources: { cpus: 4, memoryBytes: 8, limitedMemoryBytes: 2 },
    });
    expect(network.listBindableAddresses).toHaveBeenCalledWith({ subscriptionId: 'sub', itemId: 'item' });
  });

  it('asks only for what is needed', async () => {
    const { hosts, network, options } = setup();

    await options.load(service(), { networks: false });
    expect(hosts.getTarget).not.toHaveBeenCalled();

    network.listBindableAddresses.mockClear();
    await options.load(service(), { addresses: false });
    await options.load(service(false));
    expect(network.listBindableAddresses).not.toHaveBeenCalled();
  });

  it('says that something could not be read', async () => {
    const { hosts, network, options } = setup();

    hosts.getOverview.mockRejectedValue(new Error('down'));
    network.listBindableAddresses.mockRejectedValue(new Error('down'));

    await expect(options.load(service())).resolves.toEqual({ addresses: null, networks: null, resources: null });
  });
});
