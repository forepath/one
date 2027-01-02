import { inject, Injectable } from '@angular/core';
import { Actions, ofType } from '@ngrx/effects';
import { Store } from '@ngrx/store';
import { filter, map, type Observable } from 'rxjs';

import type {
  BackupChange,
  BackupChangeFailure,
  BackupChangeKind,
  BackupChangeResults,
  BackupLoadOptions,
  BackupRequest,
  BackupValueName,
  BackupValues,
  BackupView,
} from '../../types/backup-requests.types';

import {
  change,
  changeFailure,
  changeSuccess,
  closeView,
  load,
  loadFailure,
  loadSuccess,
} from './backup-manager.actions';
import {
  selectBackupBusy,
  selectBackupError,
  selectBackupLoading,
  selectBackupValue,
} from './backup-manager.selectors';

@Injectable()
export class BackupManagerFacade {
  private readonly store = inject(Store);
  private readonly actions$ = inject(Actions);

  value$<Name extends BackupValueName>(name: Name): Observable<BackupValues[Name] | null> {
    return this.store.select(selectBackupValue(name));
  }

  loading$(name: BackupValueName): Observable<boolean> {
    return this.store.select(selectBackupLoading(name));
  }

  error$(name: BackupValueName): Observable<string | null> {
    return this.store.select(selectBackupError(name));
  }

  /** A change of this kind has been sent and not been answered yet. */
  busy$(kind: BackupChangeKind): Observable<boolean> {
    return this.store.select(selectBackupBusy(kind));
  }

  /** Every time a value arrives. */
  loaded$<Name extends BackupValueName>(name: Name): Observable<BackupValues[Name]> {
    return this.actions$.pipe(
      ofType(loadSuccess),
      filter(({ request }) => request.kind === name),
      map(({ value }) => value as BackupValues[Name]),
    );
  }

  /** Every time a value cannot be read, with the reason. */
  loadFailed$(name: BackupValueName): Observable<string> {
    return this.actions$.pipe(
      ofType(loadFailure),
      filter(({ request }) => request.kind === name),
      map(({ error }) => error),
    );
  }

  /** Every time a change of this kind succeeds. */
  changed$<Kind extends BackupChangeKind>(kind: Kind): Observable<BackupChangeResults[Kind]> {
    return this.actions$.pipe(
      ofType(changeSuccess),
      filter((action) => action.kind === kind),
      map(({ result }) => result as BackupChangeResults[Kind]),
    );
  }

  /** Every time a change of one of these kinds is refused. */
  refused$(...kinds: BackupChangeKind[]): Observable<BackupChangeFailure> {
    return this.actions$.pipe(
      ofType(changeFailure),
      map(({ failure }) => failure),
      filter(({ kind }) => kinds.includes(kind)),
    );
  }

  load(request: BackupRequest, options: BackupLoadOptions = {}): void {
    this.store.dispatch(load({ request, ...options }));
  }

  change(wanted: BackupChange): void {
    this.store.dispatch(change({ change: wanted }));
  }

  closeView(view: BackupView): void {
    this.store.dispatch(closeView({ view }));
  }
}
