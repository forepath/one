import { createServicesTest } from '../testing/network-services-test.testing';

describe('NetworkManagerFailuresService', () => {
  const { events, failures, reset, subscriptionAddons, subscriptions } = createServicesTest();

  beforeEach(reset);

  it('tells the customer without the reason, which may name internals', async () => {
    await failures.notifyCollectionFailed('sub-1', 'item-1', new Error('10.0.0.5 refused'));

    expect(events.publish).toHaveBeenCalledWith(
      'addon.collection_failed',
      {
        subscriptionId: 'sub-1',
        itemId: 'item-1',
        addonId: 'addon-1',
        addonKey: 'network-manager',
        addonName: 'Network',
        planId: 'plan-1',
        planName: 'Plan',
        errorMessage: 'Unable to collect network information',
      },
      'user-1',
    );
  });

  it('says nothing when the add-on is gone, and never throws', async () => {
    subscriptionAddons.findActiveBySubscriptionId.mockResolvedValue([]);
    await failures.notifyCollectionFailed('sub-1', 'item-1', new Error('no answer'));
    subscriptions.findByIdOrThrow.mockRejectedValue(new Error('gone'));
    await failures.notifyCollectionFailed('sub-1', 'item-1', 'no answer');

    expect(events.publish).not.toHaveBeenCalled();
  });
});
