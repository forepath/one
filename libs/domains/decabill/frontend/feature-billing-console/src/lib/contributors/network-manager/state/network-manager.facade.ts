import { inject, Injectable } from '@angular/core';
import { Store } from '@ngrx/store';

import type { NetworkChangeRequest, NetworkManagerViewRef } from '../network-manager.types';

import {
  applyNetworkChange,
  clearNetworkChangeNotice,
  clearNetworkManager,
  enterNetworkManager,
  loadNetworkOverview,
  runNetworkTooling,
  selectNetworkView,
} from './network-manager.actions';
import {
  selectNetworkManagerActionError,
  selectNetworkManagerError,
  selectNetworkManagerLastChange,
  selectNetworkManagerLoading,
  selectNetworkManagerOverview,
  selectNetworkManagerPendingChange,
  selectNetworkManagerRollbackPending,
  selectNetworkManagerSelected,
  selectNetworkManagerToolingRequested,
  selectNetworkManagerWritable,
} from './network-manager.selectors';

@Injectable({
  providedIn: 'root',
})
export class NetworkManagerFacade {
  private readonly store = inject(Store);

  readonly overview$ = this.store.select(selectNetworkManagerOverview);
  readonly selected$ = this.store.select(selectNetworkManagerSelected);
  readonly loading$ = this.store.select(selectNetworkManagerLoading);
  readonly error$ = this.store.select(selectNetworkManagerError);
  readonly pendingChange$ = this.store.select(selectNetworkManagerPendingChange);
  readonly toolingRequested$ = this.store.select(selectNetworkManagerToolingRequested);
  readonly actionError$ = this.store.select(selectNetworkManagerActionError);
  readonly lastChange$ = this.store.select(selectNetworkManagerLastChange);
  readonly writable$ = this.store.select(selectNetworkManagerWritable);
  readonly rollbackPending$ = this.store.select(selectNetworkManagerRollbackPending);

  enter(subscriptionId: string, itemId: string, adminMode: boolean): void {
    this.store.dispatch(enterNetworkManager({ subscriptionId, itemId, adminMode }));
  }

  refresh(): void {
    this.store.dispatch(loadNetworkOverview({}));
  }

  select(ref: NetworkManagerViewRef | null): void {
    this.store.dispatch(selectNetworkView({ ref }));
  }

  /** Installs the tooling (removal only happens when the add-on leaves the service). */
  installTooling(): void {
    this.store.dispatch(runNetworkTooling());
  }

  apply(change: NetworkChangeRequest): void {
    this.store.dispatch(applyNetworkChange({ change }));
  }

  dismissNotice(): void {
    this.store.dispatch(clearNetworkChangeNotice());
  }

  clear(): void {
    this.store.dispatch(clearNetworkManager());
  }
}
