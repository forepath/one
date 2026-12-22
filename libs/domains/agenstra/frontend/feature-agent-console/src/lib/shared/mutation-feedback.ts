import { DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { Actions, ofType } from '@ngrx/effects';
import type { ActionCreator } from '@ngrx/store';
import { filter, map, Observable, pairwise, withLatestFrom } from 'rxjs';

/**
 * Toasts the outcome of store mutations that run outside an open modal (row actions, page buttons): when `loading$`
 * goes from `true` to `false`, a non-empty `error$` becomes an error toast, otherwise the optional `success` text
 * becomes a success toast. While `inline()` is true (e.g. the modal that started the mutation is still open) errors
 * are left to the inline alert of that modal and not toasted.
 */
export function watchMutationFeedback(options: {
  loading$: Observable<boolean>;
  error$: Observable<string | null | undefined>;
  notify: NotifyService;
  destroyRef: DestroyRef;
  /** Success text (or a function returning it, `null` for no toast). */
  success?: string | (() => string | null | undefined);
  /** True when the error is shown inline (an open modal) and must not be toasted. */
  inline?: () => boolean;
}): void {
  options.loading$
    .pipe(
      pairwise(),
      filter(([wasLoading, loading]) => wasLoading && !loading),
      withLatestFrom(options.error$),
      takeUntilDestroyed(options.destroyRef),
    )
    .subscribe(([, error]) => {
      if (error) {
        if (!options.inline?.()) {
          options.notify.error(error);
        }

        return;
      }

      const message = typeof options.success === 'function' ? options.success() : options.success;

      if (message) {
        options.notify.success(message);
      }
    });
}

/**
 * Toasts the `error` of failure actions (row / page actions that have no dialog of their own). While `inline()` is
 * true (the dialog that started the action is open and shows the error) nothing is toasted.
 */
export function watchFailureActions(options: {
  actions$: Actions;
  /** Failure action creators; each carries the readable `error`. */
  failures: ActionCreator[];
  notify: NotifyService;
  destroyRef: DestroyRef;
  inline?: () => boolean;
}): void {
  options.actions$
    .pipe(
      ofType(...options.failures),
      map((action) => (action as unknown as { error: string }).error),
      takeUntilDestroyed(options.destroyRef),
    )
    .subscribe((error) => {
      if (!options.inline?.()) {
        options.notify.error(error);
      }
    });
}
