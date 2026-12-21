import { inject, Injectable } from '@angular/core';
import { Store } from '@ngrx/store';

import type { AntivirusRequest, AntivirusSelection } from '../antivirus.types';

import {
  clearAntivirus,
  clearAntivirusNotice,
  enterAntivirus,
  loadAntivirusOverview,
  loadAntivirusQuarantine,
  runAntivirusRequest,
  selectAntivirusSection,
} from './antivirus.actions';
import {
  selectAntivirusActionError,
  selectAntivirusError,
  selectAntivirusSectionError,
  selectAntivirusLoadingOverview,
  selectAntivirusLoadingQuarantine,
  selectAntivirusLoadingScan,
  selectAntivirusNotice,
  selectAntivirusOverview,
  selectAntivirusPendingKey,
  selectAntivirusQuarantine,
  selectAntivirusScan,
  selectAntivirusScanRunning,
  selectAntivirusSelection,
  selectAntivirusSetupRunning,
} from './antivirus.selectors';

@Injectable({
  providedIn: 'root',
})
export class AntivirusFacade {
  private readonly store = inject(Store);

  readonly overview$ = this.store.select(selectAntivirusOverview);
  readonly selection$ = this.store.select(selectAntivirusSelection);
  readonly scan$ = this.store.select(selectAntivirusScan);
  readonly quarantine$ = this.store.select(selectAntivirusQuarantine);
  readonly loadingOverview$ = this.store.select(selectAntivirusLoadingOverview);
  readonly loadingScan$ = this.store.select(selectAntivirusLoadingScan);
  readonly loadingQuarantine$ = this.store.select(selectAntivirusLoadingQuarantine);
  readonly pendingKey$ = this.store.select(selectAntivirusPendingKey);
  readonly actionError$ = this.store.select(selectAntivirusActionError);
  readonly notice$ = this.store.select(selectAntivirusNotice);
  /** Load failure of the selected scan / the quarantine (inline in that section). */
  readonly sectionError$ = this.store.select(selectAntivirusSectionError);
  readonly error$ = this.store.select(selectAntivirusError);
  readonly setupRunning$ = this.store.select(selectAntivirusSetupRunning);
  readonly scanRunning$ = this.store.select(selectAntivirusScanRunning);

  enter(subscriptionId: string, itemId: string, adminMode = false): void {
    this.store.dispatch(enterAntivirus({ subscriptionId, itemId, adminMode }));
  }

  reload(): void {
    this.store.dispatch(loadAntivirusOverview({}));
  }

  reloadQuarantine(): void {
    this.store.dispatch(loadAntivirusQuarantine({}));
  }

  select(selection: AntivirusSelection | null): void {
    this.store.dispatch(selectAntivirusSection({ selection }));
  }

  run(request: AntivirusRequest, key: string): void {
    this.store.dispatch(runAntivirusRequest({ request, key }));
  }

  clearNotice(): void {
    this.store.dispatch(clearAntivirusNotice());
  }

  clear(): void {
    this.store.dispatch(clearAntivirus());
  }
}
