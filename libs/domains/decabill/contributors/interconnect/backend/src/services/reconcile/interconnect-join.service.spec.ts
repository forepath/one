import { createReconcileWorld, type ReconcileWorld } from '../../testing/interconnect-reconcile.testing';
import { ITEM_ID, SUB_ID, USER_ID } from '../../testing/interconnect-rows.testing';

describe('InterconnectJoinService', () => {
  let world: ReconcileWorld;

  beforeEach(async () => {
    world = await createReconcileWorld();
  });

  it('resumes the join of servers without tooling in the job (joins are lost on restart), once per server', async () => {
    const { members, summaries, services } = world;

    members.listDistinctItemIds = jest.fn().mockResolvedValue([]);
    summaries.listWithoutTooling.mockResolvedValue([{ itemId: ITEM_ID, subscriptionId: SUB_ID }]);
    const schedule = jest.spyOn(services.joins, 'scheduleJoin').mockImplementation(() => undefined);

    await services.joins.reconcileTenant();

    expect(schedule).toHaveBeenCalledWith(SUB_ID, ITEM_ID);

    (services.joins as unknown as { joins: Map<string, AbortController> }).joins.set(
      `default:${ITEM_ID}`,
      new AbortController(),
    );
    schedule.mockClear();
    await services.joins.reconcileTenant();

    expect(schedule).not.toHaveBeenCalled();
  });

  it('skips servers without Interconnect and deletes summaries of ended subscriptions in the job', async () => {
    const { members, summaries, subscriptions, addons, services } = world;

    members.listDistinctItemIds = jest.fn().mockResolvedValue([]);
    summaries.listWithoutTooling.mockResolvedValue([{ itemId: ITEM_ID, subscriptionId: SUB_ID }]);
    const schedule = jest.spyOn(services.joins, 'scheduleJoin').mockImplementation(() => undefined);

    addons.findActiveBySubscriptionId.mockResolvedValueOnce([]);
    await services.joins.reconcileTenant();
    expect(schedule).not.toHaveBeenCalled();

    subscriptions.findById.mockResolvedValue({ id: SUB_ID, userId: USER_ID, status: 'canceled' });
    summaries.listItems.mockResolvedValue([{ itemId: ITEM_ID, subscriptionId: SUB_ID }]);
    await services.joins.reconcileTenant();
    expect(schedule).not.toHaveBeenCalled();
    expect(summaries.deleteByItemId).toHaveBeenCalledWith(ITEM_ID);
  });

  it('prepares a fresh server after the Network Manager is ready (tooling install without memberships)', async () => {
    const { members, summaries, host, services } = world;

    summaries.findByItemId.mockResolvedValue(null);
    members.listByItemId.mockResolvedValue([]);

    expect(await services.joins.prepareItem(SUB_ID, ITEM_ID)).toBe('joining');
    expect(summaries.upsert).toHaveBeenCalledWith(ITEM_ID, SUB_ID, {});
    expect(host.startTooling).toHaveBeenCalled();
  });
});
