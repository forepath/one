import type { DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter, type Observable } from 'rxjs';

import type { NotifyApi } from '../types/host-services.types';

/**
 * Add-on tabs keep the outcome of their last action in the store (`notice` / `actionError`). This turns each new
 * value into a toast (success / error) and then clears it with `clear()`, so the message is shown once and the tab
 * itself renders no result banner. Leave `notice$` out when the tab has no success text. While `inline()` is true (an
 * open editor form shows the error itself) an error is left in the store for that form and not toasted.
 */
export function toastContributorFeedback(options: {
  notify: Pick<NotifyApi, 'success' | 'error'>;
  destroyRef: DestroyRef;
  /** Failure of the last action (error toast). */
  error$: Observable<string | null | undefined>;
  /** Result text of the last action (success toast). */
  notice$?: Observable<string | null | undefined>;
  /** Clears the consumed value(s) in the store. */
  clear: () => void;
  /** True while the error belongs to an open form that renders it inline. */
  inline?: () => boolean;
}): void {
  const { notify, destroyRef, clear } = options;

  options.error$
    .pipe(
      filter((error): error is string => !!error),
      takeUntilDestroyed(destroyRef),
    )
    .subscribe((error) => {
      if (options.inline?.()) return;

      notify.error(error);
      clear();
    });
  options.notice$
    ?.pipe(
      filter((notice): notice is string => !!notice),
      takeUntilDestroyed(destroyRef),
    )
    .subscribe((notice) => {
      notify.success(notice);
      clear();
    });
}
