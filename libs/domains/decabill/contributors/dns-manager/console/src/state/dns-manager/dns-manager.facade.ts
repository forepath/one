import { inject, Injectable } from '@angular/core';
import { Actions, ofType } from '@ngrx/effects';
import { Store } from '@ngrx/store';
import { filter, map, type Observable } from 'rxjs';

import { DNS_CHANGE_AREAS } from '../../constants/dns-manager.constants';
import type {
  DnsChange,
  DnsChangeArea,
  DnsChangeFailure,
  DnsChangeKind,
  DnsChangeResults,
  DnsRequest,
  DnsValueName,
  DnsValues,
  DnsView,
} from '../../types/dns-requests.types';

import { change, changeFailure, changeSuccess, closeView, load, loadSuccess } from './dns-manager.actions';
import { selectDnsBusy, selectDnsError, selectDnsLoading, selectDnsValue } from './dns-manager.selectors';

@Injectable()
export class DnsManagerFacade {
  private readonly store = inject(Store);
  private readonly actions$ = inject(Actions);

  value$<Name extends DnsValueName>(name: Name): Observable<DnsValues[Name] | null> {
    return this.store.select(selectDnsValue(name));
  }

  loading$(name: DnsValueName): Observable<boolean> {
    return this.store.select(selectDnsLoading(name));
  }

  error$(name: DnsValueName): Observable<string | null> {
    return this.store.select(selectDnsError(name));
  }

  /** A change of this area has been sent and not been answered yet. */
  busy$(area: DnsChangeArea): Observable<boolean> {
    return this.store.select(selectDnsBusy(area));
  }

  /** Every time a value arrives. */
  loaded$<Name extends DnsValueName>(name: Name): Observable<DnsValues[Name]> {
    return this.actions$.pipe(
      ofType(loadSuccess),
      filter(({ request }) => request.kind === name),
      map(({ value }) => value as DnsValues[Name]),
    );
  }

  /** Every time a change of this kind succeeds. */
  changed$<Kind extends DnsChangeKind>(kind: Kind): Observable<DnsChangeResults[Kind]> {
    return this.actions$.pipe(
      ofType(changeSuccess),
      filter((action) => action.change.kind === kind),
      map(({ result }) => result as DnsChangeResults[Kind]),
    );
  }

  /** Every time a change of this area is refused. */
  refused$(area: DnsChangeArea): Observable<DnsChangeFailure> {
    return this.actions$.pipe(
      ofType(changeFailure),
      map(({ failure }) => failure),
      filter(({ kind }) => DNS_CHANGE_AREAS[kind] === area),
    );
  }

  load(request: DnsRequest, options: { reset?: boolean } = {}): void {
    this.store.dispatch(load({ request, ...options }));
  }

  change(wanted: DnsChange): void {
    this.store.dispatch(change({ change: wanted }));
  }

  closeView(view: DnsView): void {
    this.store.dispatch(closeView({ view }));
  }
}
