import { DestroyRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { BehaviorSubject } from 'rxjs';

import { registerChatMutationFeedback } from './chat-mutation-feedback';

function streams() {
  return { loading$: new BehaviorSubject(false), error$: new BehaviorSubject<string | null>(null) };
}

describe('registerChatMutationFeedback', () => {
  const notify = { success: jest.fn(), error: jest.fn() };
  let s: Record<string, ReturnType<typeof streams>>;
  let createEnvironmentOpen: boolean;

  beforeEach(() => {
    jest.clearAllMocks();
    createEnvironmentOpen = false;
    s = Object.fromEntries(
      [
        'createWorkspace',
        'updateWorkspace',
        'deleteWorkspace',
        'createEnvironment',
        'updateEnvironment',
        'deleteEnvironment',
        'renameChat',
        'deleteChat',
        'saveAutonomy',
      ].map((key) => [key, streams()]),
    );
    TestBed.runInInjectionContext(() =>
      registerChatMutationFeedback({
        notify: notify as unknown as NotifyService,
        destroyRef: TestBed.inject(DestroyRef),
        createWorkspace: s['createWorkspace'],
        updateWorkspace: s['updateWorkspace'],
        deleteWorkspace: s['deleteWorkspace'],
        createEnvironment: { ...s['createEnvironment'], inline: () => createEnvironmentOpen },
        updateEnvironment: s['updateEnvironment'],
        deleteEnvironment: s['deleteEnvironment'],
        renameChat: s['renameChat'],
        deleteChat: s['deleteChat'],
        saveAutonomy: { ...s['saveAutonomy'], inline: () => true },
      }),
    );
  });

  function run(key: string, error: string | null = null): void {
    s[key].loading$.next(true);
    s[key].error$.next(error);
    s[key].loading$.next(false);
  }

  it('toasts a successful workspace deletion', () => {
    run('deleteWorkspace');

    expect(notify.success).toHaveBeenCalledWith('Workspace deleted.');
  });

  it('toasts failures of dialogs without an inline error (delete, rename)', () => {
    run('deleteEnvironment', 'in use');
    run('renameChat', 'not found');

    expect(notify.error).toHaveBeenCalledWith('in use');
    expect(notify.error).toHaveBeenCalledWith('not found');
    expect(notify.success).not.toHaveBeenCalled();
  });

  it('leaves the create environment failure inline while its dialog is open', () => {
    createEnvironmentOpen = true;
    run('createEnvironment', 'quota exceeded');
    run('saveAutonomy', 'invalid');

    expect(notify.error).not.toHaveBeenCalled();
  });
});
