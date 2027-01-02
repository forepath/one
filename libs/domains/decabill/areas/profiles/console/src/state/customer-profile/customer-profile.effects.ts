import { HttpErrorResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import type { CustomerProfileResponse } from '@decabill/profiles-api';
import { readEntryConflict } from '@forepath/shared/frontend/util-versions';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { catchError, map, of, switchMap, tap } from 'rxjs';

import { CustomerProfileService } from '../../services/customer-profile.service';

import {
  customerProfileConflict,
  disableAutoBilling,
  disableAutoBillingFailure,
  disableAutoBillingSuccess,
  enableAutoBilling,
  enableAutoBillingFailure,
  enableAutoBillingSuccess,
  loadCustomerProfile,
  loadCustomerProfileFailure,
  loadCustomerProfileSuccess,
  refreshCustomerProfile,
  setupAutoBilling,
  setupAutoBillingFailure,
  setupAutoBillingSuccess,
  updateCustomerProfile,
  updateCustomerProfileFailure,
  updateCustomerProfileSuccess,
} from './customer-profile.actions';

function normalizeError(error: unknown): string {
  if (error instanceof HttpErrorResponse && error.error) {
    const body = error.error;

    if (typeof body === 'string') return body;

    if (body && typeof body === 'object' && 'message' in body) return String(body.message);
  }

  if (error instanceof Error) return error.message;

  if (typeof error === 'string') return error;

  if (error && typeof error === 'object' && 'message' in error) return String((error as { message: unknown }).message);

  return 'An unexpected error occurred';
}

export const loadCustomerProfile$ = createEffect(
  (actions$ = inject(Actions), customerProfileService = inject(CustomerProfileService)) => {
    return actions$.pipe(
      ofType(loadCustomerProfile, refreshCustomerProfile),
      switchMap(() =>
        customerProfileService.getCustomerProfile().pipe(
          map((profile) => loadCustomerProfileSuccess({ profile })),
          catchError((error) => of(loadCustomerProfileFailure({ error: normalizeError(error) }))),
        ),
      ),
    );
  },
  { functional: true },
);

export const updateCustomerProfile$ = createEffect(
  (actions$ = inject(Actions), customerProfileService = inject(CustomerProfileService)) => {
    return actions$.pipe(
      ofType(updateCustomerProfile),
      switchMap(({ profile, version, currency }) => {
        let savedVersion: string | undefined;

        return customerProfileService.updateCustomerProfile(profile, version).pipe(
          // The billing currency has its own endpoint (only while nothing is open).
          switchMap((updatedProfile) => {
            if (currency === undefined) return of(updatedProfile);

            savedVersion = updatedProfile.version;

            return customerProfileService.updateCurrency(currency, updatedProfile.version);
          }),
          map((updatedProfile) => updateCustomerProfileSuccess({ profile: updatedProfile })),
          catchError((error) => {
            const current = readEntryConflict<CustomerProfileResponse>(error);

            return of(
              current
                ? customerProfileConflict({ current })
                : updateCustomerProfileFailure({
                    error: normalizeError(error),
                    ...(savedVersion ? { savedVersion } : {}),
                  }),
            );
          }),
        );
      }),
    );
  },
  { functional: true },
);

export const setupAutoBilling$ = createEffect(
  (actions$ = inject(Actions), customerProfileService = inject(CustomerProfileService)) => {
    return actions$.pipe(
      ofType(setupAutoBilling),
      switchMap(() =>
        customerProfileService.setupAutoBilling().pipe(
          map((response) => setupAutoBillingSuccess({ setupUrl: response.setupUrl })),
          catchError((error) => of(setupAutoBillingFailure({ error: normalizeError(error) }))),
        ),
      ),
    );
  },
  { functional: true },
);

export const setupAutoBillingRedirect$ = createEffect(
  (actions$ = inject(Actions)) => {
    return actions$.pipe(
      ofType(setupAutoBillingSuccess),
      tap(({ setupUrl }) => {
        window.location.href = setupUrl;
      }),
    );
  },
  { functional: true, dispatch: false },
);

export const enableAutoBilling$ = createEffect(
  (actions$ = inject(Actions), customerProfileService = inject(CustomerProfileService)) => {
    return actions$.pipe(
      ofType(enableAutoBilling),
      switchMap(() =>
        customerProfileService.enableAutoBilling().pipe(
          map((profile) => enableAutoBillingSuccess({ profile })),
          catchError((error) => of(enableAutoBillingFailure({ error: normalizeError(error) }))),
        ),
      ),
    );
  },
  { functional: true },
);

export const disableAutoBilling$ = createEffect(
  (actions$ = inject(Actions), customerProfileService = inject(CustomerProfileService)) => {
    return actions$.pipe(
      ofType(disableAutoBilling),
      switchMap(() =>
        customerProfileService.disableAutoBilling().pipe(
          map((profile) => disableAutoBillingSuccess({ profile })),
          catchError((error) => of(disableAutoBillingFailure({ error: normalizeError(error) }))),
        ),
      ),
    );
  },
  { functional: true },
);
