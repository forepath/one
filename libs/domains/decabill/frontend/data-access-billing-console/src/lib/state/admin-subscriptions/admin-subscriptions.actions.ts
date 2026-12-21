import { createAction, props } from '@ngrx/store';

import type { AdminSubscriptionListItem } from '../../types/billing.types';

export const loadAdminSubscriptions = createAction(
  '[AdminSubscriptions] Load Subscriptions',
  props<{ search?: string; userId?: string; page?: number; pageSize?: number }>(),
);
export const loadAdminSubscriptionsSuccess = createAction(
  '[AdminSubscriptions] Load Subscriptions Success',
  props<{ subscriptions: AdminSubscriptionListItem[]; total: number }>(),
);
export const loadAdminSubscriptionsFailure = createAction(
  '[AdminSubscriptions] Load Subscriptions Failure',
  props<{ error: string }>(),
);

export const adminCancelSubscription = createAction(
  '[AdminSubscriptions] Cancel Subscription',
  props<{ id: string }>(),
);
export const adminCancelSubscriptionSuccess = createAction(
  '[AdminSubscriptions] Cancel Subscription Success',
  props<{ subscription: AdminSubscriptionListItem }>(),
);
export const adminCancelSubscriptionFailure = createAction(
  '[AdminSubscriptions] Cancel Subscription Failure',
  props<{ error: string }>(),
);

export const adminWithdrawSubscription = createAction(
  '[AdminSubscriptions] Withdraw Subscription',
  props<{ id: string }>(),
);
export const adminWithdrawSubscriptionSuccess = createAction(
  '[AdminSubscriptions] Withdraw Subscription Success',
  props<{ subscription: AdminSubscriptionListItem }>(),
);
export const adminWithdrawSubscriptionFailure = createAction(
  '[AdminSubscriptions] Withdraw Subscription Failure',
  props<{ error: string }>(),
);

export const adminInstantCancelSubscription = createAction(
  '[AdminSubscriptions] Instant Cancel Subscription',
  props<{ id: string }>(),
);
export const adminInstantCancelSubscriptionSuccess = createAction(
  '[AdminSubscriptions] Instant Cancel Subscription Success',
  props<{ subscription: AdminSubscriptionListItem }>(),
);
export const adminInstantCancelSubscriptionFailure = createAction(
  '[AdminSubscriptions] Instant Cancel Subscription Failure',
  props<{ error: string }>(),
);

export const adminResumeSubscription = createAction(
  '[AdminSubscriptions] Resume Subscription',
  props<{ id: string }>(),
);
export const adminResumeSubscriptionSuccess = createAction(
  '[AdminSubscriptions] Resume Subscription Success',
  props<{ subscription: AdminSubscriptionListItem }>(),
);
export const adminResumeSubscriptionFailure = createAction(
  '[AdminSubscriptions] Resume Subscription Failure',
  props<{ error: string }>(),
);

/** Plan orders with confirmation handling (status `pending_confirmation`). */
export const adminConfirmSubscription = createAction(
  '[AdminSubscriptions] Confirm Subscription',
  props<{ id: string }>(),
);
export const adminConfirmSubscriptionSuccess = createAction(
  '[AdminSubscriptions] Confirm Subscription Success',
  props<{ subscription: AdminSubscriptionListItem }>(),
);
export const adminConfirmSubscriptionFailure = createAction(
  '[AdminSubscriptions] Confirm Subscription Failure',
  props<{ error: string }>(),
);

export const adminDeclineSubscription = createAction(
  '[AdminSubscriptions] Decline Subscription',
  props<{ id: string; note?: string | null }>(),
);
export const adminDeclineSubscriptionSuccess = createAction(
  '[AdminSubscriptions] Decline Subscription Success',
  props<{ subscription: AdminSubscriptionListItem }>(),
);
export const adminDeclineSubscriptionFailure = createAction(
  '[AdminSubscriptions] Decline Subscription Failure',
  props<{ error: string }>(),
);

/** Clears the last mutation failure (e.g. when a dialog opens again). */
export const clearAdminSubscriptionsMutationError = createAction('[AdminSubscriptions] Clear Mutation Error');
