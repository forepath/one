import { DestroyRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  createKnowledgeRelationFailure,
  updateKnowledgeNodeFailure,
  updateKnowledgeNodeSuccess,
  type KnowledgeNodeDto,
} from '@forepath/agenstra/frontend/data-access-agent-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { Actions } from '@ngrx/effects';
import { type Action } from '@ngrx/store';
import { Subject } from 'rxjs';

import { watchKnowledgeBoardFeedback } from './knowledge-board-feedback';

describe('watchKnowledgeBoardFeedback', () => {
  let actions$: Subject<Action>;
  let notify: { error: jest.Mock };
  let feedback: { trackUpdate: (nodeId: string) => void };

  beforeEach(() => {
    actions$ = new Subject<Action>();
    notify = { error: jest.fn() };
    feedback = TestBed.runInInjectionContext(() =>
      watchKnowledgeBoardFeedback({
        actions$: new Actions(actions$),
        notify: notify as unknown as NotifyService,
        destroyRef: TestBed.inject(DestroyRef),
      }),
    );
  });

  it('toasts failed relation and create actions', () => {
    actions$.next(createKnowledgeRelationFailure({ error: 'Relation exists' }));

    expect(notify.error).toHaveBeenCalledWith('Relation exists');
  });

  it('toasts failed updates only for updates the board started (tree batches report on their own)', () => {
    actions$.next(updateKnowledgeNodeFailure({ id: 'tree-node', error: 'Tree move failed' }));
    expect(notify.error).not.toHaveBeenCalled();

    feedback.trackUpdate('page-1');
    actions$.next(updateKnowledgeNodeFailure({ id: 'page-1', error: 'Save failed' }));
    expect(notify.error).toHaveBeenCalledWith('Save failed');

    feedback.trackUpdate('page-2');
    actions$.next(updateKnowledgeNodeSuccess({ node: { id: 'page-2' } as KnowledgeNodeDto }));
    actions$.next(updateKnowledgeNodeFailure({ id: 'page-2', error: 'Later tree failure' }));
    expect(notify.error).toHaveBeenCalledTimes(1);
  });
});
