import '@angular/localize/init';

import { DestroyRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  createAgentTaskFailure,
  deleteAgentTaskSuccess,
  runAgentTaskNowFailure,
  runAgentTaskNowSuccess,
} from '@forepath/agenstra/frontend/data-access-agent-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { Actions } from '@ngrx/effects';
import { type Action } from '@ngrx/store';
import { Subject } from 'rxjs';

import { watchAgentTaskFeedback } from './agent-tasks-feedback';

describe('watchAgentTaskFeedback', () => {
  let actions$: Subject<Action>;
  let notify: { success: jest.Mock; error: jest.Mock; info: jest.Mock };
  let inline: boolean;

  beforeEach(() => {
    actions$ = new Subject<Action>();
    notify = { success: jest.fn(), error: jest.fn(), info: jest.fn() };
    inline = false;
    TestBed.runInInjectionContext(() =>
      watchAgentTaskFeedback({
        actions$: new Actions(actions$),
        notify: notify as unknown as NotifyService,
        destroyRef: TestBed.inject(DestroyRef),
        inline: () => inline,
      }),
    );
  });

  it('toasts deleted tasks and the outcome of "Run now"', () => {
    actions$.next(deleteAgentTaskSuccess({ taskId: 't1' }));
    actions$.next(runAgentTaskNowSuccess({ taskId: 't1', queued: true }));
    actions$.next(runAgentTaskNowSuccess({ taskId: 't1', queued: false }));

    expect(notify.success).toHaveBeenCalledWith('Task deleted.');
    expect(notify.success).toHaveBeenCalledWith('Run started.');
    expect(notify.info).toHaveBeenCalledWith('A run of this task is already in progress.');
  });

  it('toasts failed task actions unless a dialog shows them inline', () => {
    actions$.next(runAgentTaskNowFailure({ taskId: 't1', error: 'Agent offline' }));
    expect(notify.error).toHaveBeenCalledWith('Agent offline');

    inline = true;
    actions$.next(createAgentTaskFailure({ error: 'Bad cron' }));
    expect(notify.error).toHaveBeenCalledTimes(1);
  });
});
