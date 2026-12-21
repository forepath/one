import { Injectable, inject } from '@angular/core';
import { Store } from '@ngrx/store';
import { take } from 'rxjs';

import {
  adminCancelSubscription,
  adminConfirmSubscription,
  adminDeclineSubscription,
  adminInstantCancelSubscription,
  adminResumeSubscription,
  adminWithdrawSubscription,
  loadAdminSubscriptions,
  clearAdminSubscriptionsMutationError,
} from './admin-subscriptions.actions';
import {
  selectAdminSubscriptions,
  selectAdminSubscriptionsCanceling,
  selectAdminSubscriptionsDeciding,
  selectAdminSubscriptionsError,
  selectAdminSubscriptionsMutationError,
  selectAdminSubscriptionsInstantCanceling,
  selectAdminSubscriptionsLoading,
  selectAdminSubscriptionsPage,
  selectAdminSubscriptionsPageSize,
  selectAdminSubscriptionsResuming,
  selectAdminSubscriptionsState,
  selectAdminSubscriptionsTotal,
  selectAdminSubscriptionsWithdrawing,
} from './admin-subscriptions.selectors';

@Injectable()
export class AdminSubscriptionsFacade {
  private readonly store = inject(Store);

  readonly subscriptions$ = this.store.select(selectAdminSubscriptions);
  readonly loading$ = this.store.select(selectAdminSubscriptionsLoading);
  readonly canceling$ = this.store.select(selectAdminSubscriptionsCanceling);
  readonly withdrawing$ = this.store.select(selectAdminSubscriptionsWithdrawing);
  readonly instantCanceling$ = this.store.select(selectAdminSubscriptionsInstantCanceling);
  readonly resuming$ = this.store.select(selectAdminSubscriptionsResuming);
  /** Confirming or declining a plan order that waits for confirmation. */
  readonly deciding$ = this.store.select(selectAdminSubscriptionsDeciding);
  /** Load failures of the list. */
  readonly error$ = this.store.select(selectAdminSubscriptionsError);
  /** Failures of mutations (cancel, withdraw, instant cancel, resume, confirm, decline). */
  readonly mutationError$ = this.store.select(selectAdminSubscriptionsMutationError);
  readonly total$ = this.store.select(selectAdminSubscriptionsTotal);
  readonly page$ = this.store.select(selectAdminSubscriptionsPage);
  readonly pageSize$ = this.store.select(selectAdminSubscriptionsPageSize);

  /** Clears the last mutation failure (e.g. before a dialog opens again). */
  clearMutationError(): void {
    this.store.dispatch(clearAdminSubscriptionsMutationError());
  }

  /** Loads page 1 (or the given page) of the filtered list; the page replaces the current rows. */
  loadSubscriptions(params?: { search?: string; userId?: string; page?: number; pageSize?: number }): void {
    this.store.dispatch(loadAdminSubscriptions(params ?? {}));
  }

  /** Loads another page of the current filter (replace-page). */
  loadPage(page: number, pageSize?: number): void {
    this.store
      .select(selectAdminSubscriptionsState)
      .pipe(take(1))
      .subscribe((state) =>
        this.store.dispatch(
          loadAdminSubscriptions({
            search: state.search ?? undefined,
            userId: state.userId ?? undefined,
            page,
            pageSize: pageSize ?? state.pageSize,
          }),
        ),
      );
  }

  cancelSubscription(id: string): void {
    this.store.dispatch(adminCancelSubscription({ id }));
  }

  withdrawSubscription(id: string): void {
    this.store.dispatch(adminWithdrawSubscription({ id }));
  }

  instantCancelSubscription(id: string): void {
    this.store.dispatch(adminInstantCancelSubscription({ id }));
  }

  resumeSubscription(id: string): void {
    this.store.dispatch(adminResumeSubscription({ id }));
  }

  /** Plan order waiting for confirmation: activate it (schedule, advance charge, provisioning, articles). */
  confirmSubscription(id: string): void {
    this.store.dispatch(adminConfirmSubscription({ id }));
  }

  /** Plan order waiting for confirmation: decline it (cancels the subscription; nothing was billed). */
  declineSubscription(id: string, note?: string | null): void {
    this.store.dispatch(adminDeclineSubscription({ id, note: note ?? null }));
  }
}
