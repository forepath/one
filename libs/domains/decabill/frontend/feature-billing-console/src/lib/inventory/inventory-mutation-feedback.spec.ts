import { DestroyRef, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { BehaviorSubject } from 'rxjs';

import { type InventoryMutationKind, watchInventoryModalSuccess } from './inventory-mutation-feedback';

describe('watchInventoryModalSuccess', () => {
  const notify = { success: jest.fn(), error: jest.fn() };

  function setup(kind: InventoryMutationKind | null = 'saveWarehouse') {
    const loading$ = new BehaviorSubject(false);
    const error$ = new BehaviorSubject<string | null>(null);
    const open = signal(true);

    TestBed.runInInjectionContext(() =>
      watchInventoryModalSuccess({
        loading$,
        error$,
        open,
        kind: () => kind,
        notify: notify as unknown as NotifyService,
        destroyRef: TestBed.inject(DestroyRef),
      }),
    );

    return { loading$, error$, open };
  }

  beforeEach(() => jest.clearAllMocks());

  it('toasts the success of a write started while its modal was open (even after the modal closed)', () => {
    const { loading$, open } = setup();

    loading$.next(true);
    open.set(false);
    loading$.next(false);

    expect(notify.success).toHaveBeenCalledWith('Warehouse saved.');
  });

  it('ignores writes of other modals and failures', () => {
    const { loading$, error$, open } = setup();

    open.set(false);
    loading$.next(true);
    loading$.next(false);

    open.set(true);
    loading$.next(true);
    error$.next('Boom');
    loading$.next(false);

    expect(notify.success).not.toHaveBeenCalled();
    expect(notify.error).not.toHaveBeenCalled();
  });
});
