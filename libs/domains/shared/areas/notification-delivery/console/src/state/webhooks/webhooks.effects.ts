import { inject } from '@angular/core';
import type { Webhook } from '@forepath/notification-delivery-api';
import { NotifyService, notificationErrorMessage } from '@forepath/shared/frontend/data-access-notification-center';
import { fpcBulkSummary, fpcRunBulk } from '@forepath/shared/frontend/ui-components';
import { readEntryConflict } from '@forepath/shared/frontend/util-versions';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { type Action, Store } from '@ngrx/store';
import {
  catchError,
  exhaustMap,
  from,
  map,
  type Observable,
  of,
  switchMap,
  takeUntil,
  tap,
  withLatestFrom,
} from 'rxjs';

import { WEBHOOK_EVENT_TEXTS } from '../../constants/webhooks.tokens';
import { BULK_LABELS } from '../../labels/webhook-list.labels';
import { WebhooksService } from '../../services/webhooks.service';
import { createBulkRun } from '../../utils/webhook-bulk.utils';
import { createEventViews } from '../../utils/webhook-event-views.utils';

import { WebhooksActions } from './webhooks.actions';
import { selectWebhookQuery } from './webhooks.selectors';

const actionFailure = (error: unknown): Observable<Action> =>
  of(WebhooksActions.actionFailure({ error: notificationErrorMessage(error) }));
const saveFailure = (error: unknown): Observable<Action> =>
  of(
    WebhooksActions.saveFailure({
      error: notificationErrorMessage(error),
      conflict: readEntryConflict<Webhook>(error),
    }),
  );
const load = createEffect(
  (actions = inject(Actions), webhooks = inject(WebhooksService), store = inject(Store)) =>
    actions.pipe(
      ofType(
        WebhooksActions.enter,
        WebhooksActions.load,
        WebhooksActions.reload,
        WebhooksActions.createSuccess,
        WebhooksActions.updateSuccess,
        WebhooksActions.removeSuccess,
        WebhooksActions.testSuccess,
        WebhooksActions.rotateSecretSuccess,
        WebhooksActions.runBulkSuccess,
      ),
      withLatestFrom(store.select(selectWebhookQuery)),
      switchMap(([, query]) => {
        const { search, page, pageSize } = query;

        // One more than shown tells whether there is another page
        return webhooks.list({ search, limit: pageSize + 1, offset: (page - 1) * pageSize }).pipe(
          map((rows) =>
            rows.length === 0 && page > 1
              ? WebhooksActions.load({ query: { ...query, page: page - 1 } })
              : WebhooksActions.loadSuccess({ webhooks: rows.slice(0, pageSize), hasNext: rows.length > pageSize }),
          ),
          catchError((error: unknown) => of(WebhooksActions.loadFailure({ error: notificationErrorMessage(error) }))),
        );
      }),
    ),
  { functional: true },
);
const loadEventTypes = createEffect(
  (actions = inject(Actions), webhooks = inject(WebhooksService)) =>
    actions.pipe(
      ofType(WebhooksActions.enter),
      switchMap(() =>
        webhooks.listEventTypes().pipe(
          map((found) => WebhooksActions.loadEventTypesSuccess({ eventTypes: found.map(({ type }) => type) })),
          catchError(() => of(WebhooksActions.loadEventTypesFailure())),
        ),
      ),
    ),
  { functional: true },
);
const create = createEffect(
  (actions = inject(Actions), webhooks = inject(WebhooksService)) =>
    actions.pipe(
      ofType(WebhooksActions.create),
      exhaustMap(({ webhook }) =>
        webhooks.create(webhook).pipe(
          map((created) => WebhooksActions.createSuccess({ webhook: created })),
          catchError(saveFailure),
        ),
      ),
    ),
  { functional: true },
);
const update = createEffect(
  (actions = inject(Actions), webhooks = inject(WebhooksService), notify = inject(NotifyService)) =>
    actions.pipe(
      ofType(WebhooksActions.update),
      exhaustMap(({ id, changes, version }) =>
        webhooks.update(id, changes, version).pipe(
          tap(() => notify.success($localize`:@@featureNotifications-webhookSaved:Webhook saved.`)),
          map((webhook) => WebhooksActions.updateSuccess({ webhook })),
          catchError(saveFailure),
        ),
      ),
    ),
  { functional: true },
);
const remove = createEffect(
  (actions = inject(Actions), webhooks = inject(WebhooksService), notify = inject(NotifyService)) =>
    actions.pipe(
      ofType(WebhooksActions.remove),
      exhaustMap(({ id }) =>
        webhooks.delete(id).pipe(
          tap(() => notify.success($localize`:@@featureNotifications-webhookDeleted:Webhook deleted.`)),
          map(() => WebhooksActions.removeSuccess()),
          catchError(actionFailure),
        ),
      ),
    ),
  { functional: true },
);
const test = createEffect(
  (actions = inject(Actions), webhooks = inject(WebhooksService)) =>
    actions.pipe(
      ofType(WebhooksActions.test),
      switchMap(({ id }) =>
        webhooks.test(id).pipe(
          map((delivery) => WebhooksActions.testSuccess({ delivery })),
          catchError(actionFailure),
        ),
      ),
    ),
  { functional: true },
);
const announceTest = createEffect(
  (actions = inject(Actions), notify = inject(NotifyService), views = createEventViews(inject(WEBHOOK_EVENT_TEXTS))) =>
    actions.pipe(
      ofType(WebhooksActions.testSuccess),
      tap(({ delivery: { eventType, httpStatus, errorMessage, success } }) =>
        notify.notify({
          severity: success ? 'success' : 'danger',
          title: success
            ? $localize`:@@featureNotifications-testSuccess:Test delivery succeeded.`
            : $localize`:@@featureNotifications-testFailed:Test delivery failed.`,
          message: [`${views(eventType).label}, HTTP ${httpStatus ?? '-'}`, errorMessage].filter(Boolean).join('. '),
        }),
      ),
    ),
  { functional: true, dispatch: false },
);
const announceFailure = createEffect(
  (actions = inject(Actions), notify = inject(NotifyService)) =>
    actions.pipe(
      ofType(WebhooksActions.actionFailure),
      tap(({ error }) => notify.error(error)),
    ),
  { functional: true, dispatch: false },
);
const runBulk = createEffect(
  (actions = inject(Actions), webhooks = inject(WebhooksService), notify = inject(NotifyService)) =>
    actions.pipe(
      ofType(WebhooksActions.runBulk),
      exhaustMap(({ kind, webhooks: chosen }) =>
        from(fpcRunBulk(chosen, createBulkRun(webhooks, kind))).pipe(
          tap((result) => notify.result(fpcBulkSummary(result, ({ name }) => name, BULK_LABELS))),
          map(({ failed, denied }) =>
            WebhooksActions.runBulkSuccess({ openIds: [...failed, ...denied].map(({ id }) => id) }),
          ),
        ),
      ),
    ),
  { functional: true },
);
const rotateSecret = createEffect(
  (actions = inject(Actions), webhooks = inject(WebhooksService)) =>
    actions.pipe(
      ofType(WebhooksActions.rotateSecret),
      exhaustMap(({ id, overlapHours }) =>
        webhooks.rotateSecret(id, overlapHours).pipe(
          map((webhook) => WebhooksActions.rotateSecretSuccess({ webhook })),
          catchError((error: unknown) =>
            of(WebhooksActions.rotateSecretFailure({ error: notificationErrorMessage(error) })),
          ),
        ),
      ),
    ),
  { functional: true },
);
const loadDeliveries = createEffect(
  (actions = inject(Actions), webhooks = inject(WebhooksService)) =>
    actions.pipe(
      ofType(WebhooksActions.loadDeliveries),
      switchMap(({ id, page, pageSize }) =>
        webhooks.listDeliveries(id, pageSize, (page - 1) * pageSize).pipe(
          map((deliveries) => WebhooksActions.loadDeliveriesSuccess({ deliveries })),
          catchError((error: unknown) =>
            of(WebhooksActions.loadDeliveriesFailure({ error: notificationErrorMessage(error) })),
          ),
          takeUntil(actions.pipe(ofType(WebhooksActions.closeDeliveries))),
        ),
      ),
    ),
  { functional: true },
);

export const webhooksEffects = {
  load,
  loadEventTypes,
  create,
  update,
  remove,
  test,
  announceTest,
  announceFailure,
  runBulk,
  rotateSecret,
  loadDeliveries,
};
