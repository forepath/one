import { inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { catchError, map, of, switchMap } from 'rxjs';

import { billingPageWindow } from '../../constants/list-paging.constants';
import { AdminBillingService } from '../../services/admin-billing.service';

import {
  loadAdminSubscriptions,
  loadAdminSubscriptionsFailure,
  loadAdminSubscriptionsSuccess,
  adminCancelSubscription,
  adminCancelSubscriptionFailure,
  adminCancelSubscriptionSuccess,
  adminWithdrawSubscription,
  adminWithdrawSubscriptionFailure,
  adminWithdrawSubscriptionSuccess,
  adminInstantCancelSubscription,
  adminInstantCancelSubscriptionFailure,
  adminInstantCancelSubscriptionSuccess,
  adminResumeSubscription,
  adminResumeSubscriptionFailure,
  adminResumeSubscriptionSuccess,
  adminConfirmSubscription,
  adminConfirmSubscriptionFailure,
  adminConfirmSubscriptionSuccess,
  adminDeclineSubscription,
  adminDeclineSubscriptionFailure,
  adminDeclineSubscriptionSuccess,
} from './admin-subscriptions.actions';

function normalizeError(error: unknown): string {
  if (error instanceof Error) return error.message;

  if (typeof error === 'string') return error;

  if (error && typeof error === 'object' && 'message' in error) return String(error.message);

  return 'An unexpected error occurred';
}

export const loadAdminSubscriptions$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminBillingService)) =>
    actions$.pipe(
      ofType(loadAdminSubscriptions),
      switchMap(({ search, userId, page, pageSize }) => {
        const { limit, offset } = billingPageWindow(page, pageSize);

        return service.listSubscriptions({ limit, offset, search, userId }).pipe(
          map((response) => loadAdminSubscriptionsSuccess({ subscriptions: response.items, total: response.total })),
          catchError((error) => of(loadAdminSubscriptionsFailure({ error: normalizeError(error) }))),
        );
      }),
    ),
  { functional: true },
);

export const adminCancelSubscription$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminBillingService)) =>
    actions$.pipe(
      ofType(adminCancelSubscription),
      switchMap(({ id }) =>
        service.cancelSubscription(id).pipe(
          map((subscription) => adminCancelSubscriptionSuccess({ subscription })),
          catchError((error) => of(adminCancelSubscriptionFailure({ error: normalizeError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const adminWithdrawSubscription$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminBillingService)) =>
    actions$.pipe(
      ofType(adminWithdrawSubscription),
      switchMap(({ id }) =>
        service.withdrawSubscription(id).pipe(
          map((subscription) => adminWithdrawSubscriptionSuccess({ subscription })),
          catchError((error) => of(adminWithdrawSubscriptionFailure({ error: normalizeError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const adminInstantCancelSubscription$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminBillingService)) =>
    actions$.pipe(
      ofType(adminInstantCancelSubscription),
      switchMap(({ id }) =>
        service.instantCancelSubscription(id).pipe(
          map((subscription) => adminInstantCancelSubscriptionSuccess({ subscription })),
          catchError((error) => of(adminInstantCancelSubscriptionFailure({ error: normalizeError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const adminResumeSubscription$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminBillingService)) =>
    actions$.pipe(
      ofType(adminResumeSubscription),
      switchMap(({ id }) =>
        service.resumeSubscription(id).pipe(
          map((subscription) => adminResumeSubscriptionSuccess({ subscription })),
          catchError((error) => of(adminResumeSubscriptionFailure({ error: normalizeError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const adminConfirmSubscription$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminBillingService)) =>
    actions$.pipe(
      ofType(adminConfirmSubscription),
      switchMap(({ id }) =>
        service.confirmSubscription(id).pipe(
          map((subscription) => adminConfirmSubscriptionSuccess({ subscription })),
          catchError((error) => of(adminConfirmSubscriptionFailure({ error: normalizeError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const adminDeclineSubscription$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminBillingService)) =>
    actions$.pipe(
      ofType(adminDeclineSubscription),
      switchMap(({ id, note }) =>
        service.declineSubscription(id, note).pipe(
          map((subscription) => adminDeclineSubscriptionSuccess({ subscription })),
          catchError((error) => of(adminDeclineSubscriptionFailure({ error: normalizeError(error) }))),
        ),
      ),
    ),
  { functional: true },
);
