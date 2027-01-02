import { inject, Injectable } from '@angular/core';
import type { ListSigningKeysParams } from '@decabill/signing-api';
import { Store } from '@ngrx/store';

import { SigningKeysActions } from './signing-keys.actions';
import {
  selectIsDownloadingRoots,
  selectIsLoadingSigningKeys,
  selectIsRotating,
  selectSigningKeys,
  selectSigningKeysError,
  selectSigningKeysTotal,
} from './signing-keys.selectors';

@Injectable()
export class SigningKeysFacade {
  private readonly store = inject(Store);

  readonly keys = this.store.selectSignal(selectSigningKeys);
  readonly total = this.store.selectSignal(selectSigningKeysTotal);
  readonly isLoading = this.store.selectSignal(selectIsLoadingSigningKeys);
  readonly isRotating = this.store.selectSignal(selectIsRotating);
  readonly isDownloadingRoots = this.store.selectSignal(selectIsDownloadingRoots);
  readonly error = this.store.selectSignal(selectSigningKeysError);

  loadKeys(query: ListSigningKeysParams): void {
    this.store.dispatch(SigningKeysActions.loadKeys({ query }));
  }

  /** The same page again, without a sign of loading. */
  reloadKeys(): void {
    this.store.dispatch(SigningKeysActions.reloadKeys());
  }

  rotatePlatformKey(): void {
    this.store.dispatch(SigningKeysActions.rotatePlatformKey());
  }

  downloadRootCertificates(): void {
    this.store.dispatch(SigningKeysActions.downloadRootCertificates());
  }
}
