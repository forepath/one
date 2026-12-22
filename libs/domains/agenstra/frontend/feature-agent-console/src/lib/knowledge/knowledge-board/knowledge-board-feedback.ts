import { DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  createKnowledgeNodeFailure,
  createKnowledgeRelationFailure,
  deleteKnowledgeRelationFailure,
  updateKnowledgeNodeFailure,
  updateKnowledgeNodeSuccess,
} from '@forepath/agenstra/frontend/data-access-agent-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { Actions, ofType } from '@ngrx/effects';

/**
 * Failed knowledge actions of the board (create, rename / move / save page, relations) as error toasts. Batch
 * operations of the tree (paste, delete, duplicate, upload) report their own summary, so only updates the board
 * started itself (`trackUpdate(id)`) are toasted here. The page alert stays for load failures.
 */
export function watchKnowledgeBoardFeedback(options: {
  actions$: Actions;
  notify: NotifyService;
  destroyRef: DestroyRef;
}): { trackUpdate: (nodeId: string) => void } {
  const { actions$, notify, destroyRef } = options;
  const boardUpdateIds = new Set<string>();

  actions$
    .pipe(
      ofType(createKnowledgeNodeFailure, createKnowledgeRelationFailure, deleteKnowledgeRelationFailure),
      takeUntilDestroyed(destroyRef),
    )
    .subscribe(({ error }) => notify.error(error));
  actions$
    .pipe(ofType(updateKnowledgeNodeSuccess, updateKnowledgeNodeFailure), takeUntilDestroyed(destroyRef))
    .subscribe((action) => {
      const id = action.type === updateKnowledgeNodeFailure.type ? action.id : action.node.id;
      const tracked = boardUpdateIds.delete(id);

      if (tracked && action.type === updateKnowledgeNodeFailure.type) {
        notify.error(action.error);
      }
    });

  return { trackUpdate: (nodeId) => boardUpdateIds.add(nodeId) };
}
