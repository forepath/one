import { inject, Injectable } from '@angular/core';
import { Store } from '@ngrx/store';

import type { NetworkPresetKind } from '../../types/network-presets.types';
import type { NetworkPresetChange } from '../../types/network-state.types';

import {
  changeNetworkPreset,
  clearNetworkPresets,
  dismissNetworkPresetOutcome,
  enterNetworkPresets,
  loadNetworkPresets,
} from './network-presets.actions';
import {
  selectNetworkPresets,
  selectNetworkPresetsError,
  selectNetworkPresetsFailure,
  selectNetworkPresetsLoading,
  selectNetworkPresetsOutcome,
  selectNetworkPresetsSaving,
} from './network-presets.selectors';

@Injectable()
export class NetworkPresetsFacade {
  private readonly store = inject(Store);

  readonly presets$ = this.store.select(selectNetworkPresets);
  readonly loading$ = this.store.select(selectNetworkPresetsLoading);
  readonly error$ = this.store.select(selectNetworkPresetsError);
  readonly saving$ = this.store.select(selectNetworkPresetsSaving);
  readonly failure$ = this.store.select(selectNetworkPresetsFailure);
  readonly outcome$ = this.store.select(selectNetworkPresetsOutcome);

  enter(kind: NetworkPresetKind, adminMode: boolean): void {
    this.store.dispatch(enterNetworkPresets({ kind, adminMode }));
  }

  clear(): void {
    this.store.dispatch(clearNetworkPresets());
  }

  refresh(): void {
    this.store.dispatch(loadNetworkPresets({}));
  }

  change(change: NetworkPresetChange): void {
    this.store.dispatch(changeNetworkPreset({ change }));
  }

  dismissOutcome(): void {
    this.store.dispatch(dismissNetworkPresetOutcome());
  }
}
