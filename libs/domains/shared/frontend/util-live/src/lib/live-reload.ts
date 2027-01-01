import { DestroyRef, effect, inject, Injector, type Signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { LiveConnection } from './live-connection';
import type { LiveUpdate, LiveWatch } from './live.types';

function toWatches(target: string | LiveWatch | readonly LiveWatch[]): readonly LiveWatch[] {
  if (typeof target === 'string') return [{ area: target }];

  return Array.isArray(target) ? target : [target as LiveWatch];
}

/**
 * Loads again when something of the page has changed on the server. Call it in the constructor or a field of the page:
 *
 * `liveReload('invoices', () => this.invoices.reload());`
 *
 * With a signal, the page can watch the entry it shows now. `null` watches nothing. The reload must not replace what
 * somebody is typing.
 */
export function liveReload(
  target: string | LiveWatch | readonly LiveWatch[] | Signal<LiveWatch | readonly LiveWatch[] | null>,
  reload: (update: LiveUpdate) => void,
): void {
  const connection = inject(LiveConnection);

  if (typeof target !== 'function') {
    connection
      .watch(...toWatches(target))
      .pipe(takeUntilDestroyed(inject(DestroyRef)))
      .subscribe(reload);

    return;
  }

  effect(
    (onCleanup) => {
      const current = target();

      if (!current) return;

      const subscription = connection.watch(...toWatches(current)).subscribe(reload);

      onCleanup(() => subscription.unsubscribe());
    },
    { injector: inject(Injector) },
  );
}
