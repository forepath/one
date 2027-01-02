import { inject } from '@angular/core';
import { NotifyService, notificationErrorMessage } from '@forepath/shared/frontend/data-access-notification-center';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { catchError, exhaustMap, map, of, switchMap, tap } from 'rxjs';

import { PackagesService } from '../../services/packages.service';

import { PackagesActions } from './packages.actions';

const loadPackages = createEffect(
  (actions = inject(Actions), service = inject(PackagesService)) =>
    actions.pipe(
      ofType(PackagesActions.loadPackages, PackagesActions.confirmPackageSuccess),
      switchMap(() =>
        service.listPackages().pipe(
          map((packages) => PackagesActions.loadPackagesSuccess({ packages })),
          catchError((error) => of(PackagesActions.loadPackagesFailure({ error: notificationErrorMessage(error) }))),
        ),
      ),
    ),
  { functional: true },
);
const confirmPackage = createEffect(
  (actions = inject(Actions), service = inject(PackagesService)) =>
    actions.pipe(
      ofType(PackagesActions.confirmPackage),
      exhaustMap(({ checksum }) =>
        service.confirmPackage({ checksum }).pipe(
          map(() => PackagesActions.confirmPackageSuccess()),
          catchError((error) => of(PackagesActions.confirmPackageFailure({ error: notificationErrorMessage(error) }))),
        ),
      ),
    ),
  { functional: true },
);
const reportSuccess = createEffect(
  (actions = inject(Actions), notify = inject(NotifyService)) =>
    actions.pipe(
      ofType(PackagesActions.confirmPackageSuccess),
      tap(() => notify.success($localize`:@@packages-confirmed:The package is confirmed.`)),
    ),
  { functional: true, dispatch: false },
);
const reportFailure = createEffect(
  (actions = inject(Actions), notify = inject(NotifyService)) =>
    actions.pipe(
      ofType(PackagesActions.confirmPackageFailure),
      tap(({ error }) => notify.error(error)),
    ),
  { functional: true, dispatch: false },
);

export const packagesEffects = { loadPackages, confirmPackage, reportSuccess, reportFailure };
