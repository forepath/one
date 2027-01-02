import { inject, Injectable } from '@angular/core';
import { Store } from '@ngrx/store';
import { filter, type Observable, take, tap } from 'rxjs';

import type {
  AlertListKind,
  AlertListRequest,
  AlertLists,
  AlertMutation,
  AlertMutationOutcome,
} from '../../types/alert-manager-state.types';
import type { AlertServiceRef } from '../../types/alert-manager.types';

import {
  clearAlertLists,
  clearAlertManager,
  clearAlertOutcome,
  enterAlertService,
  loadAlertList,
  loadAlertOverview,
  runAlertMutation,
} from './alert-manager.actions';
import {
  selectAlertList,
  selectAlertOutcome,
  selectAlertOverview,
  selectAlertOverviewError,
  selectAlertOverviewLoading,
} from './alert-manager.selectors';

/** Alerts of a service, channels, presets and the history. */
@Injectable()
export class AlertManagerFacade {
  private readonly store = inject(Store);
  private lastRequestId = 0;

  readonly overview$ = this.store.select(selectAlertOverview);
  readonly overviewLoading$ = this.store.select(selectAlertOverviewLoading);
  readonly overviewError$ = this.store.select(selectAlertOverviewError);

  list$<Kind extends AlertListKind>(kind: Kind): Observable<AlertLists[Kind]> {
    return this.store.select(selectAlertList(kind));
  }

  enterService(service: AlertServiceRef, adminMode: boolean): void {
    this.store.dispatch(enterAlertService({ service, adminMode }));
  }

  reloadOverview(): void {
    this.store.dispatch(loadAlertOverview());
  }

  load(request: AlertListRequest): void {
    this.store.dispatch(loadAlertList({ request }));
  }

  /** Empties lists, so that they do not show what belongs to something else. */
  clearLists(...kinds: AlertListKind[]): void {
    this.store.dispatch(clearAlertLists({ kinds }));
  }

  /** Starts a change at once. The answer comes once and is then gone from the state. */
  run(mutation: AlertMutation, adminMode: boolean): Observable<AlertMutationOutcome> {
    const requestId = (this.lastRequestId += 1);

    this.store.dispatch(runAlertMutation({ requestId, mutation, adminMode }));

    return this.store.select(selectAlertOutcome).pipe(
      filter((outcome): outcome is AlertMutationOutcome => outcome?.requestId === requestId),
      take(1),
      tap(() => this.store.dispatch(clearAlertOutcome({ requestId }))),
    );
  }

  /** The tab or page closes. */
  clear(): void {
    this.store.dispatch(clearAlertManager());
  }
}
