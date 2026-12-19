import { HttpErrorResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { catchError, map, of, switchMap } from 'rxjs';

import { WebhookEndpointsService } from '../../services/webhook-endpoints.service';

import {
  createAdminWebhook,
  createAdminWebhookFailure,
  createAdminWebhookSuccess,
  deleteAdminWebhook,
  deleteAdminWebhookFailure,
  deleteAdminWebhookSuccess,
  loadAdminWebhookEventTypes,
  loadAdminWebhookEventTypesFailure,
  loadAdminWebhookEventTypesSuccess,
  rotateAdminWebhookSigningSecret,
  rotateAdminWebhookSigningSecretFailure,
  rotateAdminWebhookSigningSecretSuccess,
  testAdminWebhook,
  testAdminWebhookFailure,
  testAdminWebhookSuccess,
  updateAdminWebhook,
  updateAdminWebhookFailure,
  updateAdminWebhookSuccess,
} from './admin-webhooks.actions';

function normalizeError(error: unknown): string {
  if (error instanceof HttpErrorResponse) {
    return error.error?.message ?? error.message ?? String(error.status);
  }

  if (error instanceof Error) {
    return error.message;
  }

  if (typeof error === 'string') {
    return error;
  }

  return 'An unexpected error occurred';
}

export const loadAdminWebhookEventTypes$ = createEffect(
  (actions$ = inject(Actions), svc = inject(WebhookEndpointsService)) => {
    return actions$.pipe(
      ofType(loadAdminWebhookEventTypes),
      switchMap(() =>
        svc.listEventTypes().pipe(
          map((eventTypes) => loadAdminWebhookEventTypesSuccess({ eventTypes })),
          catchError((error) => of(loadAdminWebhookEventTypesFailure({ error: normalizeError(error) }))),
        ),
      ),
    );
  },
  { functional: true },
);

export const createAdminWebhook$ = createEffect(
  (actions$ = inject(Actions), svc = inject(WebhookEndpointsService)) => {
    return actions$.pipe(
      ofType(createAdminWebhook),
      switchMap(({ dto }) =>
        svc.create(dto).pipe(
          map((endpoint) => createAdminWebhookSuccess({ endpoint })),
          catchError((error) => of(createAdminWebhookFailure({ error: normalizeError(error) }))),
        ),
      ),
    );
  },
  { functional: true },
);

export const updateAdminWebhook$ = createEffect(
  (actions$ = inject(Actions), svc = inject(WebhookEndpointsService)) => {
    return actions$.pipe(
      ofType(updateAdminWebhook),
      switchMap(({ id, dto }) =>
        svc.update(id, dto).pipe(
          map((endpoint) => updateAdminWebhookSuccess({ endpoint })),
          catchError((error) => of(updateAdminWebhookFailure({ error: normalizeError(error) }))),
        ),
      ),
    );
  },
  { functional: true },
);

export const deleteAdminWebhook$ = createEffect(
  (actions$ = inject(Actions), svc = inject(WebhookEndpointsService)) => {
    return actions$.pipe(
      ofType(deleteAdminWebhook),
      switchMap(({ id }) =>
        svc.delete(id).pipe(
          map(() => deleteAdminWebhookSuccess({ id })),
          catchError((error) => of(deleteAdminWebhookFailure({ error: normalizeError(error) }))),
        ),
      ),
    );
  },
  { functional: true },
);

export const testAdminWebhook$ = createEffect(
  (actions$ = inject(Actions), svc = inject(WebhookEndpointsService)) => {
    return actions$.pipe(
      ofType(testAdminWebhook),
      switchMap(({ id }) =>
        svc.test(id).pipe(
          map((delivery) => testAdminWebhookSuccess({ delivery })),
          catchError((error) => of(testAdminWebhookFailure({ error: normalizeError(error) }))),
        ),
      ),
    );
  },
  { functional: true },
);

export const rotateAdminWebhookSigningSecret$ = createEffect(
  (actions$ = inject(Actions), svc = inject(WebhookEndpointsService)) => {
    return actions$.pipe(
      ofType(rotateAdminWebhookSigningSecret),
      switchMap(({ id, dto }) =>
        svc.rotateSigningSecret(id, dto).pipe(
          map((endpoint) => rotateAdminWebhookSigningSecretSuccess({ endpoint })),
          catchError((error) => of(rotateAdminWebhookSigningSecretFailure({ error: normalizeError(error) }))),
        ),
      ),
    );
  },
  { functional: true },
);
