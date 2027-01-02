import { inject, Injectable } from '@angular/core';
import { Store } from '@ngrx/store';

import type { NetworkPresetService } from '../../types/network-presets.types';

import {
  assignNetworkPreset,
  chooseNetworkPresetCustomer,
  closeNetworkPresetServices,
  dismissNetworkPresetServicesOutcome,
  openNetworkPresetServices,
  resumeNetworkPresetRollout,
} from './network-preset-services.actions';
import {
  selectNetworkAssignableServices,
  selectNetworkCanResumeRollout,
  selectNetworkChoosesCustomer,
  selectNetworkOpenPreset,
  selectNetworkPresetServicesBusy,
  selectNetworkPresetServicesError,
  selectNetworkPresetServicesOutcome,
  selectNetworkPresetServicesUserId,
} from './network-preset-services.selectors';

@Injectable()
export class NetworkPresetServicesFacade {
  private readonly store = inject(Store);

  readonly preset$ = this.store.select(selectNetworkOpenPreset);
  readonly services$ = this.store.select(selectNetworkAssignableServices);
  readonly userId$ = this.store.select(selectNetworkPresetServicesUserId);
  readonly choosesCustomer$ = this.store.select(selectNetworkChoosesCustomer);
  readonly canResume$ = this.store.select(selectNetworkCanResumeRollout);
  readonly busy$ = this.store.select(selectNetworkPresetServicesBusy);
  readonly error$ = this.store.select(selectNetworkPresetServicesError);
  readonly outcome$ = this.store.select(selectNetworkPresetServicesOutcome);

  open(presetId: string, adminMode: boolean): void {
    this.store.dispatch(openNetworkPresetServices({ presetId, adminMode }));
  }

  close(): void {
    this.store.dispatch(closeNetworkPresetServices());
  }

  chooseCustomer(userId: string): void {
    this.store.dispatch(chooseNetworkPresetCustomer({ userId }));
  }

  assign(services: NetworkPresetService[]): void {
    this.store.dispatch(assignNetworkPreset({ services }));
  }

  resume(): void {
    this.store.dispatch(resumeNetworkPresetRollout());
  }

  dismissOutcome(): void {
    this.store.dispatch(dismissNetworkPresetServicesOutcome());
  }
}
