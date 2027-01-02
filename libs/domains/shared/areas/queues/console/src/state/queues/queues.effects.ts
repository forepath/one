import { inject } from '@angular/core';
import { NotifyService, notificationErrorMessage } from '@forepath/shared/frontend/data-access-notification-center';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { type Action, Store } from '@ngrx/store';
import { catchError, concatMap, filter, map, type Observable, of, switchMap, tap, withLatestFrom } from 'rxjs';

import { QueuesService } from '../../services/queues.service';

import { QueuesActions } from './queues.actions';
import { selectJobQuery } from './queues.selectors';

const loadFailure = (error: unknown): Observable<Action> =>
  of(QueuesActions.loadFailure({ error: notificationErrorMessage(error) }));
const startFailure = (error: unknown): Observable<Action> =>
  of(QueuesActions.startFailure({ error: notificationErrorMessage(error) }));
const loadOverview = createEffect(
  (actions = inject(Actions), queues = inject(QueuesService)) =>
    actions.pipe(
      ofType(QueuesActions.loadOverview),
      switchMap(() =>
        queues.getOverview().pipe(
          map((overview) => QueuesActions.loadOverviewSuccess({ overview })),
          catchError(loadFailure),
        ),
      ),
    ),
  { functional: true },
);
const loadSchedules = createEffect(
  (actions = inject(Actions), queues = inject(QueuesService)) =>
    actions.pipe(
      ofType(QueuesActions.loadSchedules, QueuesActions.runScheduleSuccess),
      switchMap(() =>
        queues.listSchedules().pipe(
          map((schedules) => QueuesActions.loadSchedulesSuccess({ schedules })),
          catchError(loadFailure),
        ),
      ),
    ),
  { functional: true },
);
const loadJobs = createEffect(
  (actions = inject(Actions), queues = inject(QueuesService)) =>
    actions.pipe(
      ofType(QueuesActions.loadJobs),
      switchMap(({ query }) =>
        queues.listJobs(query).pipe(
          map((jobs) => QueuesActions.loadJobsSuccess({ jobs })),
          catchError(loadFailure),
        ),
      ),
    ),
  { functional: true },
);
const reloadJobs = createEffect(
  (actions = inject(Actions), store = inject(Store)) =>
    actions.pipe(
      ofType(QueuesActions.retryJobSuccess),
      withLatestFrom(store.select(selectJobQuery)),
      map(([, query]) => query),
      filter((query) => query !== null),
      map((query) => QueuesActions.loadJobs({ query })),
    ),
  { functional: true },
);
const loadJob = createEffect(
  (actions = inject(Actions), queues = inject(QueuesService)) =>
    actions.pipe(
      ofType(QueuesActions.loadJob),
      switchMap(({ queue, id }) =>
        queues.getJob(queue, id).pipe(
          map((job) => QueuesActions.loadJobSuccess({ job })),
          catchError(startFailure),
        ),
      ),
    ),
  { functional: true },
);
const retryJob = createEffect(
  (actions = inject(Actions), queues = inject(QueuesService)) =>
    actions.pipe(
      ofType(QueuesActions.retryJob),
      concatMap(({ queue, id }) =>
        queues.retryJob(queue, id).pipe(
          map(() => QueuesActions.retryJobSuccess()),
          catchError(startFailure),
        ),
      ),
    ),
  { functional: true },
);
const runSchedule = createEffect(
  (actions = inject(Actions), queues = inject(QueuesService)) =>
    actions.pipe(
      ofType(QueuesActions.runSchedule),
      concatMap(({ name }) =>
        queues.runSchedule(name).pipe(
          map(() => QueuesActions.runScheduleSuccess()),
          catchError(startFailure),
        ),
      ),
    ),
  { functional: true },
);
const reportRetry = createEffect(
  (actions = inject(Actions), notify = inject(NotifyService)) =>
    actions.pipe(
      ofType(QueuesActions.retryJobSuccess),
      tap(() => notify.success($localize`:@@queues-retried:The job runs again.`)),
    ),
  { functional: true, dispatch: false },
);
const reportStart = createEffect(
  (actions = inject(Actions), notify = inject(NotifyService)) =>
    actions.pipe(
      ofType(QueuesActions.runScheduleSuccess),
      tap(() => notify.success($localize`:@@queues-started:The schedule has been started.`)),
    ),
  { functional: true, dispatch: false },
);
const reportFailure = createEffect(
  (actions = inject(Actions), notify = inject(NotifyService)) =>
    actions.pipe(
      ofType(QueuesActions.startFailure),
      tap(({ error }) => notify.error(error)),
    ),
  { functional: true, dispatch: false },
);

export const queuesEffects = {
  loadOverview,
  loadSchedules,
  loadJobs,
  reloadJobs,
  loadJob,
  retryJob,
  runSchedule,
  reportRetry,
  reportStart,
  reportFailure,
};
