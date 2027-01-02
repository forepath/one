import { inject } from '@angular/core';
import { NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';
import { saveFile } from '@forepath/shared/frontend/util-download';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { Store } from '@ngrx/store';
import { catchError, exhaustMap, map, merge, of, switchMap, tap, withLatestFrom } from 'rxjs';

import { SigningKeysService } from '../../services/signing-keys.service';
import { getRequestErrorMessage } from '../../utils/request-error.utils';

import { SigningKeysActions } from './signing-keys.actions';
import { selectSigningKeysQuery } from './signing-keys.selectors';

const loadKeys = createEffect(
  (actions = inject(Actions), store = inject(Store), keys = inject(SigningKeysService)) =>
    actions.pipe(
      ofType(SigningKeysActions.loadKeys, SigningKeysActions.reloadKeys, SigningKeysActions.rotatePlatformKeySuccess),
      withLatestFrom(store.select(selectSigningKeysQuery)),
      switchMap(([, query]) =>
        keys.list(query).pipe(
          map((page) => SigningKeysActions.loadKeysSuccess({ page })),
          catchError((error: unknown) =>
            of(
              SigningKeysActions.loadKeysFailure({
                error: getRequestErrorMessage(
                  error,
                  $localize`:@@signing-keys-loadFailed:The signing keys could not be loaded.`,
                ),
              }),
            ),
          ),
        ),
      ),
    ),
  { functional: true },
);
const rotatePlatformKey = createEffect(
  (actions = inject(Actions), keys = inject(SigningKeysService)) =>
    actions.pipe(
      ofType(SigningKeysActions.rotatePlatformKey),
      exhaustMap(() =>
        keys.rotatePlatformKey().pipe(
          map(() => SigningKeysActions.rotatePlatformKeySuccess()),
          catchError((error: unknown) =>
            of(
              SigningKeysActions.rotatePlatformKeyFailure({
                error: getRequestErrorMessage(
                  error,
                  $localize`:@@signing-keys-rotateFailed:The platform key could not be rotated.`,
                ),
              }),
            ),
          ),
        ),
      ),
    ),
  { functional: true },
);
const downloadRootCertificates = createEffect(
  (actions = inject(Actions), keys = inject(SigningKeysService)) =>
    actions.pipe(
      ofType(SigningKeysActions.downloadRootCertificates),
      exhaustMap(() =>
        keys.downloadRootCertificates().pipe(
          map((certificates) => SigningKeysActions.downloadRootCertificatesSuccess({ certificates })),
          catchError((error: unknown) =>
            of(
              SigningKeysActions.downloadRootCertificatesFailure({
                error: getRequestErrorMessage(
                  error,
                  $localize`:@@signing-keys-downloadFailed:The root certificates could not be downloaded.`,
                ),
              }),
            ),
          ),
        ),
      ),
    ),
  { functional: true },
);
const saveRootCertificates = createEffect(
  (actions = inject(Actions)) =>
    actions.pipe(
      ofType(SigningKeysActions.downloadRootCertificatesSuccess),
      tap(({ certificates }) => saveFile(certificates, 'document-signing-root-certificates.pem')),
    ),
  { functional: true, dispatch: false },
);
const reportResults = createEffect(
  (actions = inject(Actions), notify = inject(NOTIFY)) =>
    merge(
      actions.pipe(
        ofType(SigningKeysActions.rotatePlatformKeySuccess),
        tap(() => notify.success($localize`:@@signing-keys-rotated:The platform key was rotated.`)),
      ),
      actions.pipe(
        ofType(SigningKeysActions.rotatePlatformKeyFailure, SigningKeysActions.downloadRootCertificatesFailure),
        tap(({ error }) => notify.error(error)),
      ),
    ),
  { functional: true, dispatch: false },
);

export const signingKeysEffects = {
  loadKeys,
  rotatePlatformKey,
  downloadRootCertificates,
  saveRootCertificates,
  reportResults,
};
