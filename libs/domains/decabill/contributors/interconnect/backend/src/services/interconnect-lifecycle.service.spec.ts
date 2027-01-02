import { item, ITEM_2, ITEM_ID, link, member, mockOf, SUB_ID, summary } from '../testing/interconnect-rows.testing';

import { InterconnectLifecycleService } from './interconnect-lifecycle.service';

describe('InterconnectLifecycleService', () => {
  let members: Record<string, jest.Mock>;
  let links: Record<string, jest.Mock>;
  let summaries: Record<string, jest.Mock>;
  let items: Record<string, jest.Mock>;
  let nm: Record<string, jest.Mock>;
  let host: Record<string, jest.Mock>;
  let networks: Record<string, jest.Mock>;
  let reconciler: Record<string, jest.Mock>;
  let release: { releaseServer: jest.Mock };
  let service: InterconnectLifecycleService;

  beforeEach(() => {
    members = mockOf(['listBySubscriptionId', 'listByItemId'], {
      listBySubscriptionId: [member('m1')],
      listByItemId: [member('m1')],
    });
    links = mockOf(['listByMemberIds'], { listByMemberIds: [link('l1', 'm1', 'm2', { status: 'up' })] });
    summaries = mockOf(['findByItemId', 'upsert', 'deleteByItemId'], { findByItemId: summary() });
    items = mockOf(['findByIdAndSubscriptionId'], { findByIdAndSubscriptionId: item() });
    nm = mockOf(['removeOwned', 'deleteOwnedRows']);
    host = {
      assertReachable: jest.fn(),
      startTooling: jest.fn().mockReturnValue(true),
      toolingRunKind: jest.fn().mockReturnValue(null),
      toolingFailure: jest.fn().mockReturnValue(null),
    };
    release = { releaseServer: jest.fn().mockResolvedValue(undefined) };
    networks = mockOf(['leaveAllNetworks'], { leaveAllNetworks: [ITEM_2] });
    reconciler = { scheduleJoin: jest.fn(), cancelJoin: jest.fn(), trigger: jest.fn() };
    service = new InterconnectLifecycleService(
      members as never,
      links as never,
      summaries as never,
      items as never,
      nm as never,
      host as never,
      networks as never,
      reconciler as never,
      reconciler as never,
      mockOf(['listByNetworkIds'], { listByNetworkIds: [] }) as never,
      { contributions: () => [{ value: release }] } as never,
    );
  });

  it('provisions without blocking: summary row and background join', async () => {
    await service.provision(SUB_ID, ITEM_ID);

    expect(summaries.upsert).toHaveBeenCalledWith(ITEM_ID, SUB_ID, {});
    expect(reconciler.scheduleJoin).toHaveBeenCalledWith(SUB_ID, ITEM_ID);

    await service.provision(SUB_ID, undefined);
    expect(reconciler.scheduleJoin).toHaveBeenCalledTimes(1);
  });

  it('deactivation: leaves every network, peers reconciled, host cleaned through the pipeline, tooling kept', async () => {
    await service.teardown({ subscriptionId: SUB_ID, itemId: ITEM_ID, reason: 'deactivation', configDefaults: {} });

    expect(networks.leaveAllNetworks).toHaveBeenCalledWith(ITEM_ID, 'deactivation');
    expect(reconciler.trigger).toHaveBeenCalledWith([ITEM_2]);
    expect(nm.removeOwned).toHaveBeenCalledWith(
      { subscriptionId: SUB_ID, itemId: ITEM_ID },
      'interconnect',
      undefined,
      expect.objectContaining({
        kind: 'interconnect.teardown',
        apply: '/usr/local/sbin/decabill-interconnect-apply',
        files: expect.arrayContaining([
          expect.objectContaining({ path: '/etc/decabill/interconnect/interconnect.conf' }),
        ]),
      }),
    );
    expect(host.startTooling).not.toHaveBeenCalled();
  });

  it('deactivation with the uninstall flag removes the tooling in the background; cleanup errors never block', async () => {
    nm.removeOwned.mockRejectedValueOnce(new Error('unreachable'));

    await service.teardown({
      subscriptionId: SUB_ID,
      itemId: ITEM_ID,
      reason: 'deactivation',
      configDefaults: { INTERCONNECT_UNINSTALL_ON_DEACTIVATION: 'true' },
    });

    expect(host.startTooling).toHaveBeenCalledWith(
      expect.objectContaining({ id: ITEM_ID }),
      'uninstall',
      expect.anything(),
    );
  });

  it('subscription teardown is database only (no host work)', async () => {
    await service.teardown({ subscriptionId: SUB_ID, itemId: ITEM_ID, reason: 'subscription-teardown' });

    expect(networks.leaveAllNetworks).toHaveBeenCalledWith(ITEM_ID, 'subscription-teardown');
    expect(nm.deleteOwnedRows).toHaveBeenCalledWith({ subscriptionId: SUB_ID, itemId: ITEM_ID }, 'interconnect');
    expect(nm.removeOwned).not.toHaveBeenCalled();
    expect(host.startTooling).not.toHaveBeenCalled();
    expect(summaries.deleteByItemId).toHaveBeenCalledWith(ITEM_ID);
  });

  it('lets other add-ons release a server before it loses the network, and ends the service in any case', async () => {
    const params = { subscriptionId: SUB_ID, itemId: ITEM_ID };
    const order: string[] = [];

    release.releaseServer.mockImplementation(async () => {
      order.push('release');
      throw new Error('unreachable');
    });
    networks.leaveAllNetworks.mockImplementation(async () => {
      order.push('network');

      return [];
    });
    await service.teardown({ ...params, reason: 'subscription-teardown' });

    expect(release.releaseServer).toHaveBeenCalledWith(ITEM_ID);
    expect(order).toEqual(['release', 'network']);

    release.releaseServer.mockClear();
    await service.teardown({ ...params, reason: 'deactivation', configDefaults: {} });
    expect(release.releaseServer).not.toHaveBeenCalled();
  });

  it('reports readiness from the tooling and a cheap summary', async () => {
    expect(await service.readiness(ITEM_ID)).toBe('ready');

    summaries.findByItemId.mockResolvedValue(summary({ toolingInstalled: false }));
    expect(await service.readiness(ITEM_ID)).toBe('pending');
    host.toolingFailure.mockReturnValue({ at: new Date(), message: 'x' });
    expect(await service.readiness(ITEM_ID)).toBe('failed');

    expect(await service.summary(ITEM_ID)).toMatchObject({ networkCount: 1, linkCount: 1, linksUp: 1 });
  });

  it('stays active while another add-on uses the server', async () => {
    const ctx = {
      subscriptionId: SUB_ID,
      subscriptionItemId: ITEM_ID,
      addonId: 'a',
      moduleKey: 'interconnect',
      activeModuleKeys: [],
      phase: 'config-change' as const,
    };

    expect(await service.canDeactivate(ctx)).toEqual({ allowed: true });

    const [own] = await members.listByItemId(ITEM_ID);

    Object.assign(service, {
      usesRepository: { listByNetworkIds: async () => [{ label: 'Swarm shop', memberIds: [own.id] }] },
    });
    expect(await service.canDeactivate(ctx)).toMatchObject({ allowed: false, code: 'INTERCONNECT_IN_USE' });
  });
});
