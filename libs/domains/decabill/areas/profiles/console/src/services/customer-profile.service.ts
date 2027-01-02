import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { CustomerProfileResponse } from '@decabill/profiles-api';
import type { Environment } from '@forepath/decabill/frontend/util-configuration';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import { withVersion } from '@forepath/shared/frontend/util-versions';
import { Observable } from 'rxjs';

import type { AutoBillingSetupResponse, CustomerProfileDto } from '../types/profile-requests.types';

@Injectable({
  providedIn: 'root',
})
export class CustomerProfileService {
  private readonly http = inject(HttpClient);
  private readonly environment = inject<Environment>(ENVIRONMENT);

  /**
   * Get the base URL for the billing API.
   */
  private get apiUrl(): string {
    return this.environment.billing.urls.restApi;
  }

  /**
   * Get the current user's customer profile.
   */
  getCustomerProfile(): Observable<CustomerProfileResponse> {
    return this.http.get<CustomerProfileResponse>(`${this.apiUrl}/customer-profile`);
  }

  /**
   * Update the current user's customer profile. Without a profile there is no version yet.
   */
  updateCustomerProfile(profile: CustomerProfileDto, version?: string): Observable<CustomerProfileResponse> {
    return this.http.post<CustomerProfileResponse>(
      `${this.apiUrl}/customer-profile`,
      profile,
      version ? withVersion(version) : {},
    );
  }

  /**
   * Change the billing currency of the current user (`null` = tenant default). Only while nothing is open: 409 with
   * `blockers` otherwise.
   */
  updateCurrency(currency: string | null, version: string): Observable<CustomerProfileResponse> {
    return this.http.put<CustomerProfileResponse>(
      `${this.apiUrl}/customer-profile/currency`,
      { currency },
      withVersion(version),
    );
  }

  setupAutoBilling(): Observable<AutoBillingSetupResponse> {
    return this.http.post<AutoBillingSetupResponse>(`${this.apiUrl}/customer-profile/auto-billing/setup`, {});
  }

  enableAutoBilling(): Observable<CustomerProfileResponse> {
    return this.http.post<CustomerProfileResponse>(`${this.apiUrl}/customer-profile/auto-billing/enable`, {});
  }

  disableAutoBilling(): Observable<CustomerProfileResponse> {
    return this.http.post<CustomerProfileResponse>(`${this.apiUrl}/customer-profile/auto-billing/disable`, {});
  }

  /**
   * Re-run VAT ID validation for the current user's customer profile.
   */
  revalidateVatId(): Observable<CustomerProfileResponse> {
    return this.http.post<CustomerProfileResponse>(`${this.apiUrl}/customer-profile/vat-id/revalidate`, {});
  }
}
