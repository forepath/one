import { inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { Store } from '@ngrx/store';
import { catchError, map, mergeMap, of, switchMap, withLatestFrom } from 'rxjs';

import { SpoolJobsService } from '../../services/spool-jobs.service';
import { readRequestError } from '../../utils/request-errors.utils';

import {
  cancelSpoolJob,
  changeSpoolJobFailure,
  changeSpoolJobSuccess,
  loadSpoolJobs,
  loadSpoolJobsFailure,
  loadSpoolJobsSuccess,
  retrySpoolJob,
} from './spool-jobs.actions';
import { selectSpoolJobsPage } from './spool-jobs.selectors';

export const loadSpoolJobs$ = createEffect(
  (actions$ = inject(Actions), service = inject(SpoolJobsService)) =>
    actions$.pipe(
      ofType(loadSpoolJobs),
      switchMap(({ status, page, pageSize }) =>
        service.list({ status, limit: pageSize, offset: (page - 1) * pageSize }).pipe(
          map(({ items, total }) => loadSpoolJobsSuccess({ items, total })),
          catchError((error) => of(loadSpoolJobsFailure({ error: readRequestError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const changeSpoolJob$ = createEffect(
  (actions$ = inject(Actions), service = inject(SpoolJobsService)) =>
    actions$.pipe(
      ofType(retrySpoolJob, cancelSpoolJob),
      mergeMap(({ type, id }) =>
        (type === retrySpoolJob.type ? service.retry(id) : service.cancel(id)).pipe(
          map(() => changeSpoolJobSuccess()),
          catchError((error) => of(changeSpoolJobFailure({ error: readRequestError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

/** Shows the change at once, also without live updates. */
export const reloadChangedSpoolJobs$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store)) =>
    actions$.pipe(
      ofType(changeSpoolJobSuccess),
      withLatestFrom(store.select(selectSpoolJobsPage)),
      map(([, page]) => loadSpoolJobs({ ...page, isQuiet: true })),
    ),
  { functional: true },
);
