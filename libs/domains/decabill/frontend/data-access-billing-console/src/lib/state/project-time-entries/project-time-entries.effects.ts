import { inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { Store } from '@ngrx/store';
import { catchError, filter, map, of, switchMap, withLatestFrom } from 'rxjs';

import { billingPageWindow } from '../../constants/list-paging.constants';
import { ProjectTimeEntriesService } from '../../services/project-time-entries.service';
import { closeProjectTicketDetail, openProjectTicketDetail } from '../project-tickets/project-tickets.actions';
import { selectProjectTicketsProjectId } from '../project-tickets/project-tickets.selectors';
import { loadProjectSummary } from '../projects/projects.actions';

import {
  clearProjectTicketTimeEntries,
  createProjectTimeEntry,
  createProjectTimeEntryFailure,
  createProjectTimeEntrySuccess,
  deleteProjectTimeEntry,
  deleteProjectTimeEntryFailure,
  deleteProjectTimeEntrySuccess,
  loadProjectTicketTimeEntriesFailure,
  loadProjectTicketTimeEntriesPage,
  loadProjectTicketTimeEntriesPageSuccess,
  loadProjectTimeEntries,
  loadProjectTimeEntriesFailure,
  loadProjectTimeEntriesSuccess,
  updateProjectTimeEntry,
  updateProjectTimeEntryFailure,
  updateProjectTimeEntrySuccess,
} from './project-time-entries.actions';
import { selectProjectTicketTimeEntriesScope } from './project-time-entries.selectors';

function normalizeError(error: unknown): string {
  if (error instanceof Error) return error.message;

  if (typeof error === 'string') return error;

  if (error && typeof error === 'object' && 'message' in error) return String(error.message);

  return 'An unexpected error occurred';
}

export const loadProjectTimeEntries$ = createEffect(
  (actions$ = inject(Actions), service = inject(ProjectTimeEntriesService)) =>
    actions$.pipe(
      ofType(loadProjectTimeEntries),
      switchMap(({ projectId, page, pageSize, search }) => {
        const { limit, offset } = billingPageWindow(page, pageSize);

        return service.list(projectId, { limit, offset, search }).pipe(
          map((response) => loadProjectTimeEntriesSuccess({ entries: response.items, total: response.total })),
          catchError((error) => of(loadProjectTimeEntriesFailure({ error: normalizeError(error) }))),
        );
      }),
    ),
  { functional: true },
);

/**
 * One page of the open ticket's time entries (replace-page, the paged table of the ticket detail). A page that came
 * back empty while entries exist (the last row of the last page was deleted) falls back to the last page.
 */
export const loadProjectTicketTimeEntriesPage$ = createEffect(
  (actions$ = inject(Actions), service = inject(ProjectTimeEntriesService)) =>
    actions$.pipe(
      ofType(loadProjectTicketTimeEntriesPage),
      switchMap(({ projectId, ticketId, page, pageSize }) => {
        const window = billingPageWindow(page, pageSize);

        return service.list(projectId, { limit: window.limit, offset: window.offset, ticketId }).pipe(
          map((response) => {
            if (response.items.length === 0 && window.page > 1 && response.total > 0) {
              return loadProjectTicketTimeEntriesPage({
                projectId,
                ticketId,
                page: Math.ceil(response.total / window.pageSize),
                pageSize: window.pageSize,
              });
            }

            return loadProjectTicketTimeEntriesPageSuccess({ entries: response.items, total: response.total });
          }),
          catchError((error) => of(loadProjectTicketTimeEntriesFailure({ error: normalizeError(error) }))),
        );
      }),
    ),
  { functional: true },
);

/** Opening a ticket loads the first page of its time entries (in the last chosen page size). */
export const loadProjectTicketTimeEntriesOnDetailOpen$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store)) =>
    actions$.pipe(
      ofType(openProjectTicketDetail),
      withLatestFrom(store.select(selectProjectTicketsProjectId), store.select(selectProjectTicketTimeEntriesScope)),
      filter(([, projectId]) => projectId != null && projectId !== ''),
      map(([{ id }, projectId, scope]) =>
        loadProjectTicketTimeEntriesPage({ projectId: projectId!, ticketId: id, page: 1, pageSize: scope.pageSize }),
      ),
    ),
  { functional: true },
);

/** A time entry created / changed / deleted from the console reloads the open ticket's current page. */
export const reloadProjectTicketTimeEntriesPageAfterChange$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store)) =>
    actions$.pipe(
      ofType(createProjectTimeEntrySuccess, updateProjectTimeEntrySuccess, deleteProjectTimeEntrySuccess),
      withLatestFrom(store.select(selectProjectTicketTimeEntriesScope)),
      filter(([action, scope]) => {
        const projectId = 'entry' in action ? action.entry.projectId : action.projectId;

        return scope.ticketId != null && scope.projectId === projectId;
      }),
      map(([, scope]) =>
        loadProjectTicketTimeEntriesPage({
          projectId: scope.projectId!,
          ticketId: scope.ticketId!,
          page: scope.page,
          pageSize: scope.pageSize,
        }),
      ),
    ),
  { functional: true },
);

export const clearProjectTicketTimeEntriesOnDetailClose$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(closeProjectTicketDetail),
      map(() => clearProjectTicketTimeEntries()),
    ),
  { functional: true },
);

export const createProjectTimeEntry$ = createEffect(
  (actions$ = inject(Actions), service = inject(ProjectTimeEntriesService)) =>
    actions$.pipe(
      ofType(createProjectTimeEntry),
      switchMap(({ projectId, dto }) =>
        service.create(projectId, dto).pipe(
          switchMap((entry) =>
            of(createProjectTimeEntrySuccess({ entry }), loadProjectSummary({ projectId: entry.projectId })),
          ),
          catchError((error) => of(createProjectTimeEntryFailure({ error: normalizeError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const updateProjectTimeEntry$ = createEffect(
  (actions$ = inject(Actions), service = inject(ProjectTimeEntriesService)) =>
    actions$.pipe(
      ofType(updateProjectTimeEntry),
      switchMap(({ projectId, id, dto }) =>
        service.update(projectId, id, dto).pipe(
          switchMap((entry) =>
            of(updateProjectTimeEntrySuccess({ entry }), loadProjectSummary({ projectId: entry.projectId })),
          ),
          catchError((error) => of(updateProjectTimeEntryFailure({ error: normalizeError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const deleteProjectTimeEntry$ = createEffect(
  (actions$ = inject(Actions), service = inject(ProjectTimeEntriesService)) =>
    actions$.pipe(
      ofType(deleteProjectTimeEntry),
      switchMap(({ projectId, id }) =>
        service.delete(projectId, id).pipe(
          switchMap(() => of(deleteProjectTimeEntrySuccess({ id, projectId }), loadProjectSummary({ projectId }))),
          catchError((error) => of(deleteProjectTimeEntryFailure({ error: normalizeError(error) }))),
        ),
      ),
    ),
  { functional: true },
);
