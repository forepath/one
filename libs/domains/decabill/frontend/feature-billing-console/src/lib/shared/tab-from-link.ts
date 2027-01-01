import { inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';

/**
 * Opens the tab a link names (`?tab=history`), also while the page is already open. Links without a known tab keep the
 * shown one. Call in an injection context.
 */
export function openTabFromLink<T extends string>(tabs: Readonly<Record<string, T>>, open: (tab: T) => void): void {
  inject(ActivatedRoute, { optional: true })
    ?.queryParamMap?.pipe(takeUntilDestroyed())
    .subscribe((params) => {
      const name = params.get('tab') ?? '';

      if (Object.prototype.hasOwnProperty.call(tabs, name)) open(tabs[name]);
    });
}
