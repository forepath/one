import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type {
  AdminSupplierProfileDetail,
  AdminSupplierProfileListItem,
  ProfileListQuery,
  ProfilePage,
  ProfileTrustScore,
  SupplierProfileOverview,
} from '@decabill/profiles-api';
import type { Environment } from '@forepath/decabill/frontend/util-configuration';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import { withVersion } from '@forepath/shared/frontend/util-versions';
import { Observable } from 'rxjs';

import type { CustomDataEntry, SupplierProfileDto } from '../types/profile-requests.types';

@Injectable({
  providedIn: 'root',
})
export class AdminSupplierProfilesService {
  private readonly http = inject(HttpClient);
  private readonly environment = inject<Environment>(ENVIRONMENT);

  private get apiUrl(): string {
    return this.environment.billing.urls.restApi;
  }

  list(params?: ProfileListQuery): Observable<ProfilePage<AdminSupplierProfileListItem>> {
    let httpParams = new HttpParams();

    if (params?.limit != null) httpParams = httpParams.set('limit', String(params.limit));

    if (params?.offset != null) httpParams = httpParams.set('offset', String(params.offset));

    if (params?.search?.trim()) httpParams = httpParams.set('search', params.search.trim());

    return this.http.get<ProfilePage<AdminSupplierProfileListItem>>(`${this.apiUrl}/admin/billing/supplier-profiles`, {
      params: httpParams,
    });
  }

  getById(id: string): Observable<AdminSupplierProfileDetail> {
    return this.http.get<AdminSupplierProfileDetail>(`${this.apiUrl}/admin/billing/supplier-profiles/${id}`);
  }

  create(dto: SupplierProfileDto): Observable<AdminSupplierProfileDetail> {
    return this.http.post<AdminSupplierProfileDetail>(`${this.apiUrl}/admin/billing/supplier-profiles`, dto);
  }

  update(id: string, dto: SupplierProfileDto, version: string): Observable<AdminSupplierProfileDetail> {
    return this.http.post<AdminSupplierProfileDetail>(
      `${this.apiUrl}/admin/billing/supplier-profiles/${id}`,
      dto,
      withVersion(version),
    );
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/admin/billing/supplier-profiles/${id}`);
  }

  addCustomData(id: string, dto: CustomDataEntry, version: string): Observable<AdminSupplierProfileDetail> {
    return this.http.post<AdminSupplierProfileDetail>(
      `${this.apiUrl}/admin/billing/supplier-profiles/${id}/data`,
      dto,
      withVersion(version),
    );
  }

  updateCustomData(
    id: string,
    key: string,
    dto: Pick<CustomDataEntry, 'value'>,
    version: string,
  ): Observable<AdminSupplierProfileDetail> {
    return this.http.post<AdminSupplierProfileDetail>(
      `${this.apiUrl}/admin/billing/supplier-profiles/${id}/data/${encodeURIComponent(key)}`,
      dto,
      withVersion(version),
    );
  }

  deleteCustomData(id: string, key: string, version: string): Observable<AdminSupplierProfileDetail> {
    return this.http.delete<AdminSupplierProfileDetail>(
      `${this.apiUrl}/admin/billing/supplier-profiles/${id}/data/${encodeURIComponent(key)}`,
      withVersion(version),
    );
  }

  /** Context of the supplier for the admin detail page (trust snapshot, related counts). */
  getOverview(id: string): Observable<SupplierProfileOverview> {
    return this.http.get<SupplierProfileOverview>(`${this.apiUrl}/admin/billing/supplier-profiles/${id}/overview`);
  }

  getTrustScore(id: string): Observable<ProfileTrustScore> {
    return this.http.get<ProfileTrustScore>(`${this.apiUrl}/admin/billing/supplier-profiles/${id}/trust-score`);
  }

  recomputeTrustScore(id: string): Observable<ProfileTrustScore> {
    return this.http.post<ProfileTrustScore>(
      `${this.apiUrl}/admin/billing/supplier-profiles/${id}/trust-score/recompute`,
      {},
    );
  }
}
