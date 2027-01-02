import { inject, Injectable } from '@angular/core';
import type { CustomerProfileResponse } from '@decabill/profiles-api';
import { Store } from '@ngrx/store';
import { Observable } from 'rxjs';

import type { CustomerProfileDto } from '../../types/profile-requests.types';

import {
  clearCustomerProfile,
  clearCustomerProfileRefusal,
  disableAutoBilling,
  enableAutoBilling,
  loadCustomerProfile,
  refreshCustomerProfile,
  setupAutoBilling,
  updateCustomerProfile,
} from './customer-profile.actions';
import {
  selectCustomerProfile,
  selectCustomerProfileConflict,
  selectCustomerProfileRefusal,
  selectCustomerProfileSavedVersion,
  selectCustomerProfileError,
  selectCustomerProfileLoaded,
  selectCustomerProfileLoading,
  selectCustomerProfileLoadingAny,
  selectCustomerProfileUpdating,
  selectHasCustomerProfile,
  selectIsCustomerProfileComplete,
} from './customer-profile.selectors';

@Injectable({
  providedIn: 'root',
})
export class CustomerProfileFacade {
  private readonly store = inject(Store);

  getCustomerProfile$(): Observable<CustomerProfileResponse | null> {
    return this.store.select(selectCustomerProfile);
  }

  getCustomerProfileLoading$(): Observable<boolean> {
    return this.store.select(selectCustomerProfileLoading);
  }

  /** A load has completed since the store was created / cleared (false before the first load). */
  getCustomerProfileLoaded$(): Observable<boolean> {
    return this.store.select(selectCustomerProfileLoaded);
  }

  getCustomerProfileUpdating$(): Observable<boolean> {
    return this.store.select(selectCustomerProfileUpdating);
  }

  getCustomerProfileLoadingAny$(): Observable<boolean> {
    return this.store.select(selectCustomerProfileLoadingAny);
  }

  getCustomerProfileError$(): Observable<string | null> {
    return this.store.select(selectCustomerProfileError);
  }

  getCustomerProfileConflict$(): Observable<CustomerProfileResponse | null> {
    return this.store.select(selectCustomerProfileConflict);
  }

  /** An error or a conflict. Either way the dialog stays open. */
  getCustomerProfileRefusal$(): Observable<string | null> {
    return this.store.select(selectCustomerProfileRefusal);
  }

  /** The profile was saved, only its currency was not: the next attempt continues from here. */
  getCustomerProfileSavedVersion$(): Observable<string | null> {
    return this.store.select(selectCustomerProfileSavedVersion);
  }

  hasCustomerProfile$(): Observable<boolean> {
    return this.store.select(selectHasCustomerProfile);
  }

  isCustomerProfileComplete$(): Observable<boolean> {
    return this.store.select(selectIsCustomerProfileComplete);
  }

  loadCustomerProfile(): void {
    this.store.dispatch(loadCustomerProfile());
  }

  refreshCustomerProfile(): void {
    this.store.dispatch(refreshCustomerProfile());
  }

  clearRefusal(): void {
    this.store.dispatch(clearCustomerProfileRefusal());
  }

  /** Saves the profile; with `currency` (`null` = tenant default) the billing currency is changed afterwards. */
  updateCustomerProfile(profile: CustomerProfileDto, version?: string, currency?: string | null): void {
    this.store.dispatch(
      updateCustomerProfile({
        profile,
        ...(version ? { version } : {}),
        ...(currency === undefined ? {} : { currency }),
      }),
    );
  }

  setupAutoBilling(): void {
    this.store.dispatch(setupAutoBilling());
  }

  enableAutoBilling(): void {
    this.store.dispatch(enableAutoBilling());
  }

  disableAutoBilling(): void {
    this.store.dispatch(disableAutoBilling());
  }

  clearCustomerProfile(): void {
    this.store.dispatch(clearCustomerProfile());
  }
}
