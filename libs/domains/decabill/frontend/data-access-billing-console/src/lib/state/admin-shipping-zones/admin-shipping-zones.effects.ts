import { inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { catchError, concatMap, map, of, switchMap } from 'rxjs';

import { AdminShippingZonesService } from '../../services/admin-shipping-zones.service';

import {
  createAdminShippingZone,
  createAdminShippingZoneFailure,
  createAdminShippingZoneSuccess,
  deleteAdminShippingZone,
  deleteAdminShippingZoneFailure,
  deleteAdminShippingZoneSuccess,
  loadAdminShippingZones,
  loadAdminShippingZonesFailure,
  loadAdminShippingZonesSuccess,
  updateAdminShippingZone,
  updateAdminShippingZoneFailure,
  updateAdminShippingZoneSuccess,
} from './admin-shipping-zones.actions';

/** Server message of a failed request (validation arrays joined), else the error text. */
export function normalizeShippingZoneError(error: unknown): string {
  if (error && typeof error === 'object' && 'error' in error) {
    const body = (error as { error?: unknown }).error;

    if (typeof body === 'string' && body.trim()) return body;

    const message = body && typeof body === 'object' ? (body as { message?: unknown }).message : undefined;

    if (Array.isArray(message)) return message.join(', ');

    if (typeof message === 'string') return message;
  }

  if (error instanceof Error) return error.message;

  if (typeof error === 'string') return error;

  return 'An unexpected error occurred';
}

export const loadAdminShippingZones$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminShippingZonesService)) =>
    actions$.pipe(
      ofType(loadAdminShippingZones),
      switchMap(() =>
        service.list().pipe(
          map((zones) => loadAdminShippingZonesSuccess({ zones })),
          catchError((error) => of(loadAdminShippingZonesFailure({ error: normalizeShippingZoneError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const createAdminShippingZone$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminShippingZonesService)) =>
    actions$.pipe(
      ofType(createAdminShippingZone),
      concatMap(({ dto }) =>
        service.create(dto).pipe(
          map((zone) => createAdminShippingZoneSuccess({ zone })),
          catchError((error) => of(createAdminShippingZoneFailure({ error: normalizeShippingZoneError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const updateAdminShippingZone$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminShippingZonesService)) =>
    actions$.pipe(
      ofType(updateAdminShippingZone),
      concatMap(({ id, dto }) =>
        service.update(id, dto).pipe(
          map((zone) => updateAdminShippingZoneSuccess({ zone })),
          catchError((error) => of(updateAdminShippingZoneFailure({ error: normalizeShippingZoneError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const deleteAdminShippingZone$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminShippingZonesService)) =>
    actions$.pipe(
      ofType(deleteAdminShippingZone),
      concatMap(({ id }) =>
        service.delete(id).pipe(
          map(() => deleteAdminShippingZoneSuccess({ id })),
          catchError((error) => of(deleteAdminShippingZoneFailure({ error: normalizeShippingZoneError(error) }))),
        ),
      ),
    ),
  { functional: true },
);
