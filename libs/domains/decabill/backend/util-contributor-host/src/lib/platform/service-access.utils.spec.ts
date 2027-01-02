import { isLiveAccessibleSubscriptionStatus } from './service-access.utils';
import { SubscriptionStatus } from './service-status.types';

describe('isLiveAccessibleSubscriptionStatus', () => {
  it.each([SubscriptionStatus.ACTIVE, SubscriptionStatus.PENDING_CANCEL, SubscriptionStatus.PENDING_BACKORDER])(
    'keeps a service with the status "%s" open',
    (status) => expect(isLiveAccessibleSubscriptionStatus(status)).toBe(true),
  );

  it('closes a service whose subscription has ended', () => {
    expect(isLiveAccessibleSubscriptionStatus(SubscriptionStatus.CANCELED)).toBe(false);
  });
});
