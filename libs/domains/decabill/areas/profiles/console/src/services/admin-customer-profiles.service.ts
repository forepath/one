import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type {
  AdminCustomerProfileDetail,
  AdminCustomerProfileListItem,
  CustomerProfileOverview,
  CustomerProfileResponse,
  ProfileListQuery,
  ProfilePage,
  ProfileTrustScore,
} from '@decabill/profiles-api';
import type { Environment } from '@forepath/decabill/frontend/util-configuration';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import { withVersion } from '@forepath/shared/frontend/util-versions';
import { Observable } from 'rxjs';

import type {
  CreateAdminCustomerProfileDto,
  CustomDataEntry,
  CustomerProfileDto,
} from '../types/profile-requests.types';

@Injectable({
  providedIn: 'root',
})
export class AdminCustomerProfilesService {
  private readonly http = inject(HttpClient);
  private readonly environment = inject<Environment>(ENVIRONMENT);

  private get apiUrl(): string {
    return this.environment.billing.urls.restApi;
  }

  list(params?: ProfileListQuery): Observable<ProfilePage<AdminCustomerProfileListItem>> {
    let httpParams = new HttpParams();

    if (params?.limit != null) httpParams = httpParams.set('limit', String(params.limit));

    if (params?.offset != null) httpParams = httpParams.set('offset', String(params.offset));

    if (params?.search?.trim()) httpParams = httpParams.set('search', params.search.trim());

    return this.http.get<ProfilePage<AdminCustomerProfileListItem>>(`${this.apiUrl}/admin/billing/customer-profiles`, {
      params: httpParams,
    });
  }

  getById(id: string): Observable<AdminCustomerProfileDetail> {
    return this.http.get<AdminCustomerProfileDetail>(`${this.apiUrl}/admin/billing/customer-profiles/${id}`);
  }

  getTrustScore(id: string): Observable<ProfileTrustScore> {
    return this.http.get<ProfileTrustScore>(`${this.apiUrl}/admin/billing/customer-profiles/${id}/trust-score`);
  }

  recomputeTrustScore(id: string): Observable<ProfileTrustScore> {
    return this.http.post<ProfileTrustScore>(
      `${this.apiUrl}/admin/billing/customer-profiles/${id}/trust-score/recompute`,
      {},
    );
  }

  create(dto: CreateAdminCustomerProfileDto): Observable<CustomerProfileResponse> {
    return this.http.post<CustomerProfileResponse>(`${this.apiUrl}/admin/billing/customer-profiles`, dto);
  }

  update(id: string, dto: CustomerProfileDto, version: string): Observable<CustomerProfileResponse> {
    return this.http.post<CustomerProfileResponse>(
      `${this.apiUrl}/admin/billing/customer-profiles/${id}`,
      dto,
      withVersion(version),
    );
  }

  /** Change the billing currency of a customer (`null` = tenant default); 409 with `blockers` while anything is open. */
  updateCurrency(id: string, currency: string | null, version: string): Observable<AdminCustomerProfileDetail> {
    return this.http.put<AdminCustomerProfileDetail>(
      `${this.apiUrl}/admin/billing/customer-profiles/${id}/currency`,
      {
        currency,
      },
      withVersion(version),
    );
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/admin/billing/customer-profiles/${id}`);
  }

  addCustomData(id: string, dto: CustomDataEntry, version: string): Observable<AdminCustomerProfileDetail> {
    return this.http.post<AdminCustomerProfileDetail>(
      `${this.apiUrl}/admin/billing/customer-profiles/${id}/data`,
      dto,
      withVersion(version),
    );
  }

  updateCustomData(
    id: string,
    key: string,
    dto: Pick<CustomDataEntry, 'value'>,
    version: string,
  ): Observable<AdminCustomerProfileDetail> {
    return this.http.post<AdminCustomerProfileDetail>(
      `${this.apiUrl}/admin/billing/customer-profiles/${id}/data/${encodeURIComponent(key)}`,
      dto,
      withVersion(version),
    );
  }

  deleteCustomData(id: string, key: string, version: string): Observable<AdminCustomerProfileDetail> {
    return this.http.delete<AdminCustomerProfileDetail>(
      `${this.apiUrl}/admin/billing/customer-profiles/${id}/data/${encodeURIComponent(key)}`,
      withVersion(version),
    );
  }

  /** Context of the profile for the admin detail page (trust snapshot, account security, related counts). */
  getOverview(id: string): Observable<CustomerProfileOverview> {
    return this.http.get<CustomerProfileOverview>(`${this.apiUrl}/admin/billing/customer-profiles/${id}/overview`);
  }
}
