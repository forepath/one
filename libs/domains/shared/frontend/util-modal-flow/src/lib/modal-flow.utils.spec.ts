import { DestroyRef, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BehaviorSubject, of } from 'rxjs';

import { MODAL_TRANSITION_MS } from './constants/modal-flow.constants';
import {
  hideModal,
  type ModalSwapState,
  restoreUnderlyingModal,
  showModal,
  swapToOverlayModal,
  watchMutationModalClose,
} from './modal-flow.utils';

describe('modal flow', () => {
  beforeEach(() => jest.useFakeTimers({ doNotFake: ['queueMicrotask'] }));
  afterEach(() => jest.useRealTimers());

  it('opens and closes a dialog', () => {
    const open = signal(false);

    showModal(open);
    expect(open()).toBe(true);
    hideModal(open);
    expect(open()).toBe(false);
  });

  describe('two dialogs', () => {
    it('hides the first one, shows the second one afterwards, and brings the first one back', async () => {
      const underlyingOpen = signal(true);
      const overlayOpen = signal(false);
      const swapState: ModalSwapState = { suspended: false };

      swapToOverlayModal({ underlyingOpen, overlayOpen, swapState });
      expect([underlyingOpen(), overlayOpen(), swapState.suspended]).toEqual([false, false, true]);

      jest.advanceTimersByTime(MODAL_TRANSITION_MS);
      expect(overlayOpen()).toBe(true);

      overlayOpen.set(false);
      restoreUnderlyingModal({ underlyingOpen, swapState });
      await Promise.resolve();
      expect(underlyingOpen()).toBe(true);
      expect(swapState).toEqual({ suspended: false, restoring: true });
    });

    it('shows the second one right away if the first one is not open', async () => {
      const overlayOpen = signal(false);
      const swapState: ModalSwapState = { suspended: false };

      swapToOverlayModal({ underlyingOpen: signal(false), overlayOpen, swapState });
      await Promise.resolve();
      expect(overlayOpen()).toBe(true);
      expect(swapState.suspended).toBe(false);
    });

    it('does nothing if the second one is already open', () => {
      const underlyingOpen = signal(true);

      swapToOverlayModal({ underlyingOpen, overlayOpen: signal(true), swapState: { suspended: false } });
      expect(underlyingOpen()).toBe(true);
    });

    it('brings nothing back without a swap', async () => {
      const underlyingOpen = signal(false);

      restoreUnderlyingModal({ underlyingOpen, swapState: { suspended: false } });
      await Promise.resolve();
      expect(underlyingOpen()).toBe(false);
    });
  });

  describe('after a change', () => {
    function setup(error: string | null) {
      const loading$ = new BehaviorSubject(false);
      const open = signal(true);
      const onSuccess = jest.fn();

      watchMutationModalClose({
        loading$,
        error$: of(error),
        open,
        destroyRef: TestBed.inject(DestroyRef),
        onSuccess,
      });
      loading$.next(true);
      expect(open()).toBe(true);
      loading$.next(false);

      return { open, onSuccess };
    }

    it('closes the dialog', () => {
      const { open, onSuccess } = setup(null);

      expect(open()).toBe(false);
      expect(onSuccess).toHaveBeenCalledTimes(1);
    });

    it('keeps the dialog open if the change failed', () => {
      const { open, onSuccess } = setup('Boom');

      expect(open()).toBe(true);
      expect(onSuccess).not.toHaveBeenCalled();
    });
  });
});
