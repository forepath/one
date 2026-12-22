import { inject, Injectable } from '@angular/core';
import { Store } from '@ngrx/store';
import type { Observable } from 'rxjs';

import type { ContributorNavigationArea } from '../../types/contributor-navigation.types';

import { clearContributorNavigation, loadContributorNavigation } from './contributor-navigation.actions';
import {
  selectContributorNavigationAdmin,
  selectContributorNavigationCustomer,
  selectContributorNavigationHasEntry,
  selectContributorNavigationLoaded,
  selectContributorNavigationLoading,
} from './contributor-navigation.selectors';

/** Sidebar entries of add-on modules (customer and admin area) for the signed-in user. */
@Injectable()
export class ContributorNavigationFacade {
  private readonly store = inject(Store);

  readonly customerEntries$ = this.store.select(selectContributorNavigationCustomer);
  readonly adminEntries$ = this.store.select(selectContributorNavigationAdmin);
  readonly loaded$ = this.store.select(selectContributorNavigationLoaded);
  readonly loading$ = this.store.select(selectContributorNavigationLoading);

  hasEntry$(area: ContributorNavigationArea, id: string): Observable<boolean> {
    return this.store.select(selectContributorNavigationHasEntry(area, id));
  }

  load(): void {
    this.store.dispatch(loadContributorNavigation());
  }

  clear(): void {
    this.store.dispatch(clearContributorNavigation());
  }
}
