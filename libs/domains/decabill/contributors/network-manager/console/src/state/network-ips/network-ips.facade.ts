import { inject, Injectable } from '@angular/core';
import { Store } from '@ngrx/store';

import type { NetworkServiceRef } from '../../types/network-presets.types';
import type { NetworkIpsChange } from '../../types/network-state.types';

import { changeNetworkIps, clearNetworkIps, dismissNetworkIpsOutcome, enterNetworkIps } from './network-ips.actions';
import {
  selectNetworkIps,
  selectNetworkIpsActionError,
  selectNetworkIpsBusy,
  selectNetworkIpsError,
  selectNetworkIpsOutcome,
  selectNetworkIpsTransitional,
} from './network-ips.selectors';

@Injectable()
export class NetworkIpsFacade {
  private readonly store = inject(Store);

  readonly ips$ = this.store.select(selectNetworkIps);
  readonly error$ = this.store.select(selectNetworkIpsError);
  readonly busy$ = this.store.select(selectNetworkIpsBusy);
  readonly transitional$ = this.store.select(selectNetworkIpsTransitional);
  readonly actionError$ = this.store.select(selectNetworkIpsActionError);
  readonly outcome$ = this.store.select(selectNetworkIpsOutcome);

  enter(ref: NetworkServiceRef): void {
    this.store.dispatch(enterNetworkIps({ ref }));
  }

  clear(): void {
    this.store.dispatch(clearNetworkIps());
  }

  change(change: NetworkIpsChange): void {
    this.store.dispatch(changeNetworkIps({ change }));
  }

  dismissOutcome(): void {
    this.store.dispatch(dismissNetworkIpsOutcome());
  }
}
