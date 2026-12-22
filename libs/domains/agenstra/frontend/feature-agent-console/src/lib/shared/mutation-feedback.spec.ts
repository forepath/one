import { DestroyRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { Actions } from '@ngrx/effects';
import { createAction, props, type Action } from '@ngrx/store';
import { BehaviorSubject, Subject } from 'rxjs';

import { watchFailureActions, watchMutationFeedback } from './mutation-feedback';

describe('watchMutationFeedback', () => {
  const notify = { success: jest.fn(), error: jest.fn() };

  function setup(options: { success?: string | (() => string | null); inline?: () => boolean } = {}) {
    const loading$ = new BehaviorSubject(false);
    const error$ = new BehaviorSubject<string | null>(null);

    TestBed.runInInjectionContext(() =>
      watchMutationFeedback({
        loading$,
        error$,
        notify: notify as unknown as NotifyService,
        destroyRef: TestBed.inject(DestroyRef),
        ...options,
      }),
    );

    return { loading$, error$ };
  }

  beforeEach(() => jest.clearAllMocks());

  it('toasts the error when the mutation fails outside a modal', () => {
    const { loading$, error$ } = setup({ success: 'Saved' });

    loading$.next(true);
    error$.next('Boom');
    loading$.next(false);

    expect(notify.error).toHaveBeenCalledWith('Boom');
    expect(notify.success).not.toHaveBeenCalled();
  });

  it('leaves the error to an open modal (inline)', () => {
    const { loading$, error$ } = setup({ inline: () => true });

    loading$.next(true);
    error$.next('Boom');
    loading$.next(false);

    expect(notify.error).not.toHaveBeenCalled();
  });

  it('toasts the success text (static or computed)', () => {
    const { loading$ } = setup({ success: () => 'Done' });

    loading$.next(true);
    loading$.next(false);

    expect(notify.success).toHaveBeenCalledWith('Done');
  });

  it('stays silent without a success text', () => {
    const { loading$ } = setup();

    loading$.next(true);
    loading$.next(false);

    expect(notify.success).not.toHaveBeenCalled();
    expect(notify.error).not.toHaveBeenCalled();
  });
});

describe('watchFailureActions', () => {
  const failed = createAction('[Test] Failed', props<{ error: string }>());
  const other = createAction('[Test] Other', props<{ error: string }>());

  it('toasts the error of the given failure actions unless a dialog shows it inline', () => {
    const notify = { error: jest.fn() };
    const actions$ = new Subject<Action>();
    let inline = false;

    TestBed.runInInjectionContext(() =>
      watchFailureActions({
        actions$: new Actions(actions$),
        failures: [failed],
        notify: notify as unknown as NotifyService,
        destroyRef: TestBed.inject(DestroyRef),
        inline: () => inline,
      }),
    );

    actions$.next(failed({ error: 'boom' }));
    actions$.next(other({ error: 'ignored' }));
    inline = true;
    actions$.next(failed({ error: 'inline' }));

    expect(notify.error).toHaveBeenCalledTimes(1);
    expect(notify.error).toHaveBeenCalledWith('boom');
  });
});
