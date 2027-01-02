import { NetworkManagerIpsNoticesService } from './network-manager-ips-notices.service';

describe('NetworkManagerIpsNoticesService', () => {
  const notify = Object.assign(jest.fn(), { resolve: jest.fn() });
  const notices = { forModule: jest.fn(() => notify) };
  const service = new NetworkManagerIpsNoticesService(notices as never);
  const item = { id: 'item-1', subscriptionId: 'sub-1' } as never;

  beforeEach(() => jest.clearAllMocks());

  it('reports that IDS / IPS does not run on the service', () => {
    service.reportRunning(item, false);

    expect(notices.forModule).toHaveBeenCalledWith('network-manager', { subscriptionId: 'sub-1', itemId: 'item-1' });
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({ code: 'network_manager.ips_inactive', severity: 'danger' }),
    );
  });

  it('ends the notice once it runs again', () => {
    service.reportRunning(item, true);

    expect(notify).not.toHaveBeenCalled();
    expect(notify.resolve).toHaveBeenCalledWith(expect.objectContaining({ code: 'network_manager.ips_inactive' }));
  });
});
