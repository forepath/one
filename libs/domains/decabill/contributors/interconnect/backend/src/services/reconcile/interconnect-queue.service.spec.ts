import { getTenantIdOrDefault, runWithTenantId } from '@forepath/shared/backend/util-http-context';

import { ITEM_2, ITEM_ID, member, mockOf, NETWORK_ID } from '../../testing/interconnect-rows.testing';

import { InterconnectQueueService } from './interconnect-queue.service';

describe('InterconnectQueueService', () => {
  const members = mockOf(['listByNetworkIds', 'listByIds'], {
    listByNetworkIds: [member('m1', { itemId: ITEM_ID }), member('x', { itemId: null })],
    listByIds: [member('gw', { itemId: ITEM_2 })],
  });
  const peerings = mockOf(['listActiveByNetworkIds'], {
    listActiveByNetworkIds: [{ gatewayAMemberId: 'gw', gatewayBMemberId: null }],
  });
  let queue: InterconnectQueueService;

  beforeEach(() => {
    jest.useFakeTimers();
    queue = new InterconnectQueueService(members as never, peerings as never);
  });

  afterEach(() => {
    queue.onModuleDestroy();
    jest.useRealTimers();
  });

  it('runs once for several requests, in the tenant of the caller', async () => {
    const tenants: string[] = [];
    const reconcile = jest.fn(async (_itemId: string) => {
      tenants.push(getTenantIdOrDefault());

      return 'applied' as const;
    });

    queue.setReconcile(reconcile);
    runWithTenantId('other', () => {
      queue.trigger([ITEM_ID, ITEM_ID]);
      queue.trigger([ITEM_ID]);
    });
    await jest.runAllTimersAsync();

    expect(reconcile.mock.calls).toEqual([[ITEM_ID]]);
    expect(tenants).toEqual(['other']);
  });

  it('tries busy servers again, and goes on after an error', async () => {
    const reconcile = jest
      .fn()
      .mockResolvedValueOnce('busy')
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValue('applied');

    queue.setReconcile(reconcile);
    queue.trigger([ITEM_ID]);
    await jest.runAllTimersAsync();
    expect(reconcile).toHaveBeenCalledTimes(2);

    queue.trigger([ITEM_ID]);
    await jest.runAllTimersAsync();
    expect(reconcile).toHaveBeenCalledTimes(3);
  });

  it('runs again when a server changes while it is being brought in line', async () => {
    let finish: () => void = () => undefined;
    const reconcile = jest
      .fn()
      .mockImplementationOnce(() => new Promise((resolve) => (finish = (): void => resolve('applied'))))
      .mockResolvedValue('applied');

    queue.setReconcile(reconcile);

    const first = queue.reconcileNow('default:a', ITEM_ID);

    await queue.reconcileNow('default:a', ITEM_ID);
    expect(reconcile).toHaveBeenCalledTimes(1);

    finish();
    await first;
    await jest.runAllTimersAsync();
    expect(reconcile).toHaveBeenCalledTimes(2);
  });

  it('includes the gateways of peerings', async () => {
    await expect(queue.itemIdsOfNetworks([NETWORK_ID])).resolves.toEqual([ITEM_ID, ITEM_2]);

    const trigger = jest.spyOn(queue, 'trigger').mockImplementation(() => undefined);

    await queue.triggerNetwork(NETWORK_ID);
    expect(trigger).toHaveBeenCalledWith([ITEM_ID, ITEM_2]);
  });
});
