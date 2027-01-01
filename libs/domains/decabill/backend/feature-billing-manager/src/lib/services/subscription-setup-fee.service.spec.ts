import { SubscriptionSetupFeeService } from './subscription-setup-fee.service';

describe('SubscriptionSetupFeeService', () => {
  const createUniqueBySourceRef = jest.fn();
  const findBySubscriptionId = jest.fn();
  const service = new SubscriptionSetupFeeService(
    { createUniqueBySourceRef } as never,
    { findBySubscriptionId } as never,
  );
  const subscription = { id: 'sub-1', userId: 'user-1', number: 'SUB-1', currency: 'EUR', setupFeeNet: '25' } as never;

  beforeEach(() => jest.resetAllMocks());

  it('records every fee under its own key, not for failed add-ons', async () => {
    findBySubscriptionId.mockResolvedValue([
      { id: 'row-1', status: 'pending', setupFeeSnapshot: '3', addonNameSnapshot: 'Backups' },
      { id: 'row-2', status: 'failed', setupFeeSnapshot: '4', addonNameSnapshot: 'DNS' },
      { id: 'row-3', status: 'active', setupFeeSnapshot: null, addonNameSnapshot: 'Updates' },
    ]);

    await service.record(subscription);

    expect(
      createUniqueBySourceRef.mock.calls.map(([position]) => [position.sourceRef, position.adjustmentNet]),
    ).toEqual([
      ['setup:sub-1', '25.0000'],
      ['setup_addon:row-1', '3.0000'],
    ]);
    expect(createUniqueBySourceRef.mock.calls[1][0].description).toContain('Backups');
  });

  it('records nothing without fees', async () => {
    findBySubscriptionId.mockResolvedValue([]);

    await service.record({ ...(subscription as object), setupFeeNet: null } as never);

    expect(createUniqueBySourceRef).not.toHaveBeenCalled();
  });
});
