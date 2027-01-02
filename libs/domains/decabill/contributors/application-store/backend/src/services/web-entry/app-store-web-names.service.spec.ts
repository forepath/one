import { AppStoreWebNamesService } from './app-store-web-names.service';

describe('AppStoreWebNamesService', () => {
  const service = { subscription: { id: 'sub-b' }, item: { id: 'b' } } as never;
  const setup = () => {
    const installations = { updateStatus: jest.fn() };
    const leases = { moveLeases: jest.fn(), unpublishLeases: jest.fn() };
    const exposure = { applyDns: jest.fn() };
    const dns = { removeOwnedRecords: jest.fn(), listOwnedRecords: jest.fn(async (): Promise<object[]> => []) };
    const names = new AppStoreWebNamesService(
      installations as never,
      { owner: (ref: string) => ({ module: 'application-store', ref }) } as never,
      leases as never,
      exposure as never,
      dns as never,
    );

    return { installations, leases, exposure, dns, names };
  };
  const installation = (itemId: string | null) =>
    ({ id: 'app', webServer: itemId && { itemId, subscriptionId: `sub-${itemId}` } }) as never;

  it('move to another entry server with the application', async () => {
    const { dns, exposure, installations, leases, names } = setup();
    const app = installation('a');

    await names.applyNames(app, service, { asAdmin: false });

    expect(dns.removeOwnedRecords).toHaveBeenCalledWith('sub-a', { module: 'application-store', ref: 'app' });
    expect(leases.moveLeases).toHaveBeenCalledWith('a', 'b', 'app');
    expect(exposure.applyDns).toHaveBeenCalledWith(service, app, { asAdmin: false }, []);
    expect(installations.updateStatus).toHaveBeenCalledWith('app', {
      webServer: { itemId: 'b', subscriptionId: 'sub-b' },
    });
  });

  it('stay on the same server', async () => {
    const { dns, installations, leases, names } = setup();

    await names.applyNames(installation('b'), service, { asAdmin: false });

    expect(dns.removeOwnedRecords).not.toHaveBeenCalled();
    expect(leases.moveLeases).not.toHaveBeenCalled();
    expect(installations.updateStatus).not.toHaveBeenCalled();
  });

  it('are removed completely or it is repeated', async () => {
    const { dns, leases, names } = setup();
    const cleanup = { subscriptionId: 'sub-a', itemId: 'a', installationId: 'app' } as never;

    await expect(names.removeRecords(cleanup)).resolves.toBe(true);
    expect(leases.unpublishLeases).toHaveBeenCalledWith('a', 'app');

    dns.listOwnedRecords.mockResolvedValue([{ ownerRef: 'app' }]);
    await expect(names.removeRecords(cleanup)).rejects.toThrow('did not remove all records');
  });
});
