import { DestroyRef, WritableSignal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter, Observable, of, pairwise, withLatestFrom } from 'rxjs';

import { MODAL_TRANSITION_MS } from './constants/modal-flow.constants';

export function showModal(open: WritableSignal<boolean>): void {
  open.set(true);
}

export function hideModal(open: WritableSignal<boolean>): void {
  open.set(false);
}

export type ModalSwapState = {
  suspended: boolean;
  /**
   * Set by {@link restoreUnderlyingModal} while the underlying modal reopens after an overlay. An underlying
   * modal that refills its form whenever it opens checks it (and clears it) to keep the edits in progress.
   */
  restoring?: boolean;
};

/**
 * Hide an open underlying `fpc-modal`, show overlay, then restore underlying via
 * {@link restoreUnderlyingModal} from the overlay `(closed)` handler.
 */
export function swapToOverlayModal(options: {
  underlyingOpen?: WritableSignal<boolean>;
  overlayOpen: WritableSignal<boolean>;
  swapState: ModalSwapState;
}): void {
  if (options.overlayOpen() || options.swapState.suspended) {
    return;
  }

  if (!options.underlyingOpen?.()) {
    queueMicrotask(() => options.overlayOpen.set(true));

    return;
  }

  options.swapState.suspended = true;
  options.underlyingOpen.set(false);
  setTimeout(() => options.overlayOpen.set(true), MODAL_TRANSITION_MS);
}

/** Call from an overlay `fpc-modal` `(closed)` when opened via {@link swapToOverlayModal}. */
export function restoreUnderlyingModal(options: {
  underlyingOpen: WritableSignal<boolean>;
  swapState: ModalSwapState;
}): void {
  if (!options.swapState.suspended) {
    return;
  }

  options.swapState.suspended = false;
  options.swapState.restoring = true;
  queueMicrotask(() => options.underlyingOpen.set(true));
}

export function watchMutationModalClose(options: {
  loading$: Observable<boolean>;
  error$?: Observable<string | null | undefined>;
  open: WritableSignal<boolean>;
  destroyRef: DestroyRef;
  onSuccess?: () => void;
}): void {
  const error$ = options.error$ ?? of(null);

  options.loading$
    .pipe(
      pairwise(),
      filter(([wasLoading, loading]) => wasLoading && !loading),
      withLatestFrom(error$),
      filter(([, error]) => !error),
      takeUntilDestroyed(options.destroyRef),
    )
    .subscribe(() => {
      hideModal(options.open);
      options.onSuccess?.();
    });
}
