import { inject, Injectable } from '@angular/core';
import { Store } from '@ngrx/store';

import type { NetworkPresetKind, NetworkServiceRef } from '../../types/network-presets.types';
import type { NetworkServicePresetChange } from '../../types/network-state.types';

import {
  changeNetworkServicePreset,
  clearNetworkServicePresets,
  dismissNetworkServicePresetOutcome,
  enterNetworkServicePresets,
} from './network-service-presets.actions';
import {
  selectNetworkAssignedPresets,
  selectNetworkAvailablePresets,
  selectNetworkCanAddPreset,
  selectNetworkServicePresetsActionError,
  selectNetworkServicePresetsBusy,
  selectNetworkServicePresetsError,
  selectNetworkServicePresetsLoading,
  selectNetworkServicePresetsOutcome,
} from './network-service-presets.selectors';

@Injectable()
export class NetworkServicePresetsFacade {
  private readonly store = inject(Store);

  readonly assigned$ = this.store.select(selectNetworkAssignedPresets);
  readonly available$ = this.store.select(selectNetworkAvailablePresets);
  readonly canAdd$ = this.store.select(selectNetworkCanAddPreset);
  readonly loading$ = this.store.select(selectNetworkServicePresetsLoading);
  readonly error$ = this.store.select(selectNetworkServicePresetsError);
  readonly busy$ = this.store.select(selectNetworkServicePresetsBusy);
  readonly actionError$ = this.store.select(selectNetworkServicePresetsActionError);
  readonly outcome$ = this.store.select(selectNetworkServicePresetsOutcome);

  enter(ref: NetworkServiceRef, kind: NetworkPresetKind): void {
    this.store.dispatch(enterNetworkServicePresets({ ref, kind }));
  }

  clear(): void {
    this.store.dispatch(clearNetworkServicePresets());
  }

  change(change: NetworkServicePresetChange): void {
    this.store.dispatch(changeNetworkServicePreset({ change }));
  }

  dismissOutcome(): void {
    this.store.dispatch(dismissNetworkServicePresetOutcome());
  }
}
