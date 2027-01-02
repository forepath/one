import { ITEM, OWNER, SUB, UpdateManagerTestServices } from '../testing/update-manager-services.testing';

describe('UpdateManagerFailuresService', () => {
  it('announces the failure without details of the server', async () => {
    const { failures, publisher } = new UpdateManagerTestServices();

    await failures.notifyCollectionFailed(SUB, ITEM, new Error('ssh: 203.0.113.10 refused'));

    expect(publisher.publish).toHaveBeenCalledWith(
      'addon.collection_failed',
      {
        subscriptionId: SUB,
        itemId: ITEM,
        addonId: 'addon-update-manager',
        addonKey: 'update-manager',
        addonName: 'update-manager',
        planId: 'plan',
        planName: 'Plan',
        errorMessage: 'Unable to collect update information',
      },
      OWNER,
    );
  });

  it('says nothing once the add-on is gone', async () => {
    const { failures, publisher } = new UpdateManagerTestServices({ moduleKeys: [] });

    await failures.notifyCollectionFailed(SUB, ITEM, new Error('down'));

    expect(publisher.publish).not.toHaveBeenCalled();
  });
});
