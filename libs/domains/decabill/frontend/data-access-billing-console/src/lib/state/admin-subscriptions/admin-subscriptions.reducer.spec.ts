import type { AdminSubscriptionListItem } from '../../types/billing.types';

import {
  adminCancelSubscription,
  adminCancelSubscriptionFailure,
  adminCancelSubscriptionSuccess,
  adminConfirmSubscription,
  adminConfirmSubscriptionFailure,
  clearAdminSubscriptionsMutationError,
  loadAdminSubscriptions,
  loadAdminSubscriptionsFailure,
  loadAdminSubscriptionsSuccess,
} from './admin-subscriptions.actions';
import { adminSubscriptionsReducer, initialAdminSubscriptionsState } from './admin-subscriptions.reducer';
import { selectAdminSubscriptionsError, selectAdminSubscriptionsMutationError } from './admin-subscriptions.selectors';

describe('adminSubscriptionsReducer', () => {
  const subscription = { id: 'sub-1', status: 'active' } as unknown as AdminSubscriptionListItem;

  it('keeps load failures in error', () => {
    const loading = adminSubscriptionsReducer(initialAdminSubscriptionsState, loadAdminSubscriptions({}));
    const failed = adminSubscriptionsReducer(loading, loadAdminSubscriptionsFailure({ error: 'load failed' }));

    expect(failed).toEqual(expect.objectContaining({ loading: false, error: 'load failed', mutationError: null }));
  });

  it('writes mutation failures to mutationError, not to the load error', () => {
    const loaded = adminSubscriptionsReducer(
      initialAdminSubscriptionsState,
      loadAdminSubscriptionsSuccess({ subscriptions: [subscription], total: 1 }),
    );
    const canceling = adminSubscriptionsReducer(loaded, adminCancelSubscription({ id: 'sub-1' }));

    expect(canceling.canceling).toBe(true);

    const failed = adminSubscriptionsReducer(canceling, adminCancelSubscriptionFailure({ error: 'not allowed' }));

    expect(failed).toEqual(expect.objectContaining({ canceling: false, error: null, mutationError: 'not allowed' }));

    const retried = adminSubscriptionsReducer(failed, adminCancelSubscription({ id: 'sub-1' }));

    expect(retried.mutationError).toBeNull();

    const cancelled = adminSubscriptionsReducer(
      retried,
      adminCancelSubscriptionSuccess({ subscription: { ...subscription, status: 'canceled' } as never }),
    );

    expect(cancelled.subscriptions[0].status).toBe('canceled');
    expect(cancelled.mutationError).toBeNull();
  });

  it('does not clear a load error when a mutation starts', () => {
    const loadFailed = adminSubscriptionsReducer(
      initialAdminSubscriptionsState,
      loadAdminSubscriptionsFailure({ error: 'load failed' }),
    );
    const deciding = adminSubscriptionsReducer(loadFailed, adminConfirmSubscription({ id: 'sub-1' }));
    const failed = adminSubscriptionsReducer(deciding, adminConfirmSubscriptionFailure({ error: 'boom' }));
    const root = { adminSubscriptions: failed };

    expect(selectAdminSubscriptionsError(root)).toBe('load failed');
    expect(selectAdminSubscriptionsMutationError(root)).toBe('boom');
    expect(adminSubscriptionsReducer(failed, clearAdminSubscriptionsMutationError())).toEqual(
      expect.objectContaining({ error: 'load failed', mutationError: null }),
    );
  });
});
