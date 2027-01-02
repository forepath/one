import { AppStoreRemovalService } from './app-store-removal.service';

describe('AppStoreRemovalService', () => {
  const installation = { id: 'app', project: 'as-one', subscriptionId: 'sub', subscriptionItemId: 'item' } as never;
  const operation = (deleteData = false) =>
    ({ kind: 'uninstall', params: { deleteData }, actorUserId: 'user', asAdmin: false }) as never;
  const setup = () => {
    const installations = { updateStatus: jest.fn(), delete: jest.fn() };
    const leases = { releaseLeases: jest.fn(async () => ['a.example.net']) };
    const events = { installation: jest.fn() };
    const reports = { audit: jest.fn() };
    const containers = { hosts: { getTarget: async () => 'target' }, projects: { removeOwned: jest.fn() } };
    const dns = { removeOwnedRecords: jest.fn(async () => 2) };
    const network = { removeOwned: jest.fn(async () => undefined) };
    const log: string[] = [];
    const removal = new AppStoreRemovalService(
      installations as never,
      { owner: (ref: string) => ({ module: 'application-store', ref }) } as never,
      leases as never,
      events as never,
      reports as never,
      containers as never,
      dns as never,
      network as never,
    );

    return { installations, leases, events, containers, dns, network, log, removal };
  };

  it('removes the project with everything other add-ons have for it', async () => {
    const { installations, events, containers, network, log, removal } = setup();

    await removal.uninstall(installation, operation(true), log);

    expect(containers.projects.removeOwned).toHaveBeenCalledWith(
      'target',
      { module: 'application-store', ref: 'app' },
      'as-one',
      { volumes: true },
      { actorUserId: 'user', asAdmin: false },
    );
    expect(network.removeOwned).toHaveBeenCalledWith(
      { subscriptionId: 'sub', itemId: 'item' },
      'application-store',
      'app',
    );
    expect(log).toEqual(['Removing as-one with its data', '2 DNS records removed', 'Released a.example.net']);
    expect(events.installation).toHaveBeenCalledWith('app_installation.uninstalled', installation, {
      operation: 'uninstall',
    });
    expect(installations.delete).toHaveBeenCalledWith('app');
  });

  it('goes on when records, addresses or openings cannot be removed', async () => {
    const { installations, leases, dns, network, log, removal } = setup();

    dns.removeOwnedRecords.mockRejectedValue(new Error('a'));
    leases.releaseLeases.mockRejectedValue(new Error('b'));
    network.removeOwned.mockRejectedValue(new Error('c'));
    await removal.uninstall(installation, operation(), log);

    expect(log).toEqual(['Removing as-one', 'Random addresses not released: b', 'Firewall openings not removed: c']);
    expect(installations.delete).toHaveBeenCalled();
  });

  it('keeps the application when its containers cannot be removed', async () => {
    const { installations, containers, log, removal } = setup();

    containers.projects.removeOwned.mockRejectedValue(new Error('down'));

    await expect(removal.uninstall(installation, operation(), log)).rejects.toThrow('down');
    expect(installations.delete).not.toHaveBeenCalled();
  });
});
