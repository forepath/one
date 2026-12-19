import { inject, Injectable } from '@angular/core';
import { Store } from '@ngrx/store';
import { Observable } from 'rxjs';

import type { CustomerProfileDto, CustomerProfileResponse } from '../../types/billing.types';

import {
  clearCustomerProfile,
  disableAutoBilling,
  enableAutoBilling,
  loadCustomerProfile,
  setupAutoBilling,
  updateCustomerProfile,
} from './customer-profile.actions';
import {
  selectCustomerProfile,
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

  hasCustomerProfile$(): Observable<boolean> {
    return this.store.select(selectHasCustomerProfile);
  }

  isCustomerProfileComplete$(): Observable<boolean> {
    return this.store.select(selectIsCustomerProfileComplete);
  }

  loadCustomerProfile(): void {
    this.store.dispatch(loadCustomerProfile());
  }

  /** Saves the profile; with `currency` (`null` = tenant default) the billing currency is changed afterwards. */
  updateCustomerProfile(profile: CustomerProfileDto, currency?: string | null): void {
    this.store.dispatch(
      currency === undefined ? updateCustomerProfile({ profile }) : updateCustomerProfile({ profile, currency }),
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
