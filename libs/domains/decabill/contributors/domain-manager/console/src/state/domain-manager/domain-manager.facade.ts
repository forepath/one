import { inject, Injectable } from '@angular/core';
import { Actions, ofType } from '@ngrx/effects';
import { Store } from '@ngrx/store';
import { filter, map, type Observable } from 'rxjs';

import { DOMAIN_CHANGE_AREAS } from '../../constants/domain-requests.constants';
import type { RegisteredDomain } from '../../types/domain-manager.types';
import type {
  DomainChange,
  DomainChangeArea,
  DomainChangeFailure,
  DomainChangeKind,
  DomainChangeResults,
  DomainLoadOptions,
  DomainRequest,
  DomainUpdate,
  DomainValueName,
  DomainValues,
  DomainView,
} from '../../types/domain-requests.types';
import { isDomainUpdate } from '../../utils/domain-changes.utils';

import { change, changeFailure, changeSuccess, closeView, load, loadSuccess } from './domain-manager.actions';
import {
  selectDomainBusy,
  selectDomainError,
  selectDomainLoading,
  selectDomainValue,
} from './domain-manager.selectors';

@Injectable()
export class DomainManagerFacade {
  private readonly store = inject(Store);
  private readonly actions$ = inject(Actions);

  value$<Name extends DomainValueName>(name: Name): Observable<DomainValues[Name] | null> {
    return this.store.select(selectDomainValue(name));
  }

  loading$(name: DomainValueName): Observable<boolean> {
    return this.store.select(selectDomainLoading(name));
  }

  error$(name: DomainValueName): Observable<string | null> {
    return this.store.select(selectDomainError(name));
  }

  /** A change of this area has been sent and not been answered yet. */
  busy$(area: DomainChangeArea): Observable<boolean> {
    return this.store.select(selectDomainBusy(area));
  }

  /** Every time a value arrives. */
  loaded$<Name extends DomainValueName>(name: Name): Observable<DomainValues[Name]> {
    return this.actions$.pipe(
      ofType(loadSuccess),
      filter(({ request }) => request.kind === name),
      map(({ value }) => value as DomainValues[Name]),
    );
  }

  /** Every time a change of this kind succeeds. */
  changed$<Kind extends DomainChangeKind>(kind: Kind): Observable<DomainChangeResults[Kind]> {
    return this.actions$.pipe(
      ofType(changeSuccess),
      filter((action) => action.change.kind === kind),
      map(({ result }) => result as DomainChangeResults[Kind]),
    );
  }

  /** Every time a domain itself was changed, with the change. */
  updated$(): Observable<{ update: DomainUpdate; domain: RegisteredDomain }> {
    return this.actions$.pipe(
      ofType(changeSuccess),
      filter(({ change: { kind } }) => isDomainUpdate(kind)),
      map(({ change: update, result }) => ({ update: update as DomainUpdate, domain: result as RegisteredDomain })),
    );
  }

  /** Every time a change of this area is refused. */
  refused$(area: DomainChangeArea): Observable<DomainChangeFailure> {
    return this.actions$.pipe(
      ofType(changeFailure),
      map(({ failure }) => failure),
      filter(({ kind }) => DOMAIN_CHANGE_AREAS[kind] === area),
    );
  }

  load(request: DomainRequest, options: DomainLoadOptions = {}): void {
    this.store.dispatch(load({ request, ...options }));
  }

  change(wanted: DomainChange): void {
    this.store.dispatch(change({ change: wanted }));
  }

  closeView(view: DomainView): void {
    this.store.dispatch(closeView({ view }));
  }
}
