import { inject, Injectable } from '@angular/core';
import { Store } from '@ngrx/store';

import { PackagesActions } from './packages.actions';
import { selectIsConfirming, selectPackages, selectPackagesError, selectUnconfirmedCount } from './packages.selectors';

@Injectable()
export class PackagesFacade {
  private readonly store = inject(Store);

  readonly packages = this.store.selectSignal(selectPackages);
  readonly unconfirmedCount = this.store.selectSignal(selectUnconfirmedCount);
  readonly isConfirming = this.store.selectSignal(selectIsConfirming);
  readonly error = this.store.selectSignal(selectPackagesError);

  loadPackages(): void {
    this.store.dispatch(PackagesActions.loadPackages());
  }

  confirmPackage(checksum: string): void {
    this.store.dispatch(PackagesActions.confirmPackage({ checksum }));
  }
}
