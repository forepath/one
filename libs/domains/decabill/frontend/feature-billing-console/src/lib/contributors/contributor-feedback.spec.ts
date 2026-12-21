import { DestroyRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { BehaviorSubject } from 'rxjs';

import { toastContributorFeedback } from './contributor-feedback';

describe('toastContributorFeedback', () => {
  it('toasts each new error / notice once and clears it', () => {
    const notify = { success: jest.fn(), error: jest.fn() };
    const error$ = new BehaviorSubject<string | null>(null);
    const notice$ = new BehaviorSubject<string | null>(null);
    const clear = jest.fn(() => {
      error$.next(null);
      notice$.next(null);
    });

    TestBed.runInInjectionContext(() =>
      toastContributorFeedback({
        notify: notify as unknown as NotifyService,
        destroyRef: TestBed.inject(DestroyRef),
        error$,
        notice$,
        clear,
      }),
    );

    expect(notify.error).not.toHaveBeenCalled();
    error$.next('Restart failed');
    notice$.next('Settings saved.');

    expect(notify.error).toHaveBeenCalledTimes(1);
    expect(notify.error).toHaveBeenCalledWith('Restart failed');
    expect(notify.success).toHaveBeenCalledWith('Settings saved.');
    expect(clear).toHaveBeenCalledTimes(2);
  });

  it('leaves errors of an open form inline', () => {
    const notify = { success: jest.fn(), error: jest.fn() };
    const error$ = new BehaviorSubject<string | null>(null);
    const clear = jest.fn();

    TestBed.runInInjectionContext(() =>
      toastContributorFeedback({
        notify: notify as unknown as NotifyService,
        destroyRef: TestBed.inject(DestroyRef),
        error$,
        clear,
        inline: () => true,
      }),
    );
    error$.next('Invalid compose file');

    expect(notify.error).not.toHaveBeenCalled();
    expect(clear).not.toHaveBeenCalled();
  });
});
