import { DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  createAgentTaskFailure,
  deleteAgentTaskFailure,
  deleteAgentTaskSuccess,
  runAgentTaskNowFailure,
  runAgentTaskNowSuccess,
  updateAgentTaskFailure,
} from '@forepath/agenstra/frontend/data-access-agent-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { Actions, ofType } from '@ngrx/effects';

/**
 * Toasts of the tasks page: deleted / run started / run already in progress, and failed task actions. While `inline()`
 * is true (the editor or the delete confirmation is open) failures stay in that dialog's inline alert.
 */
export function watchAgentTaskFeedback(options: {
  actions$: Actions;
  notify: NotifyService;
  destroyRef: DestroyRef;
  inline: () => boolean;
}): void {
  const { actions$, notify, destroyRef } = options;

  actions$
    .pipe(
      ofType(createAgentTaskFailure, updateAgentTaskFailure, deleteAgentTaskFailure, runAgentTaskNowFailure),
      takeUntilDestroyed(destroyRef),
    )
    .subscribe(({ error }) => {
      if (!options.inline()) {
        notify.error(error);
      }
    });
  actions$
    .pipe(ofType(deleteAgentTaskSuccess), takeUntilDestroyed(destroyRef))
    .subscribe(() => notify.success($localize`:@@featureAgentTasks-taskDeleted:Task deleted.`));
  actions$
    .pipe(ofType(runAgentTaskNowSuccess), takeUntilDestroyed(destroyRef))
    .subscribe(({ queued }) =>
      queued
        ? notify.success($localize`:@@featureAgentTasks-runStarted:Run started.`)
        : notify.info($localize`:@@featureAgentTasks-runAlreadyInProgress:A run of this task is already in progress.`),
    );
}
