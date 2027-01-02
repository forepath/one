import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type {
  AdminEmployeeProfileDetail,
  AdminEmployeeProfileListItem,
  EmployeeProfileOverview,
  EmployeeProfileResponse,
  ProfileListQuery,
  ProfilePage,
  ProfileTrustScore,
  RevaluedEmployeeCosts,
} from '@decabill/profiles-api';
import type { Environment } from '@forepath/decabill/frontend/util-configuration';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import { withVersion } from '@forepath/shared/frontend/util-versions';
import { Observable } from 'rxjs';

import type {
  CreateAdminEmployeeProfileDto,
  CustomDataEntry,
  EmployeeProfileDto,
  RevalueEmployeeCostsDto,
} from '../types/profile-requests.types';

@Injectable({
  providedIn: 'root',
})
export class AdminEmployeeProfilesService {
  private readonly http = inject(HttpClient);
  private readonly environment = inject<Environment>(ENVIRONMENT);

  private get apiUrl(): string {
    return this.environment.billing.urls.restApi;
  }

  list(params?: ProfileListQuery): Observable<ProfilePage<AdminEmployeeProfileListItem>> {
    let httpParams = new HttpParams();

    if (params?.limit != null) httpParams = httpParams.set('limit', String(params.limit));

    if (params?.offset != null) httpParams = httpParams.set('offset', String(params.offset));

    if (params?.search?.trim()) httpParams = httpParams.set('search', params.search.trim());

    return this.http.get<ProfilePage<AdminEmployeeProfileListItem>>(`${this.apiUrl}/admin/billing/employee-profiles`, {
      params: httpParams,
    });
  }

  /** Own employee profile (admins and managers), or null. */
  getOwn(): Observable<EmployeeProfileResponse | null> {
    return this.http.get<EmployeeProfileResponse | null>(`${this.apiUrl}/employee-profile`);
  }

  getById(id: string): Observable<AdminEmployeeProfileDetail> {
    return this.http.get<AdminEmployeeProfileDetail>(`${this.apiUrl}/admin/billing/employee-profiles/${id}`);
  }

  create(dto: CreateAdminEmployeeProfileDto): Observable<AdminEmployeeProfileDetail> {
    return this.http.post<AdminEmployeeProfileDetail>(`${this.apiUrl}/admin/billing/employee-profiles`, dto);
  }

  update(id: string, dto: EmployeeProfileDto, version: string): Observable<AdminEmployeeProfileDetail> {
    return this.http.post<AdminEmployeeProfileDetail>(
      `${this.apiUrl}/admin/billing/employee-profiles/${id}`,
      dto,
      withVersion(version),
    );
  }

  /** Values the employee's project hours and trips of a period again at the current internal rate. */
  revalue(id: string, dto: RevalueEmployeeCostsDto): Observable<RevaluedEmployeeCosts> {
    return this.http.post<RevaluedEmployeeCosts>(`${this.apiUrl}/admin/billing/employee-profiles/${id}/revalue`, dto);
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/admin/billing/employee-profiles/${id}`);
  }

  addCustomData(id: string, dto: CustomDataEntry, version: string): Observable<AdminEmployeeProfileDetail> {
    return this.http.post<AdminEmployeeProfileDetail>(
      `${this.apiUrl}/admin/billing/employee-profiles/${id}/data`,
      dto,
      withVersion(version),
    );
  }

  updateCustomData(
    id: string,
    key: string,
    dto: Pick<CustomDataEntry, 'value'>,
    version: string,
  ): Observable<AdminEmployeeProfileDetail> {
    return this.http.post<AdminEmployeeProfileDetail>(
      `${this.apiUrl}/admin/billing/employee-profiles/${id}/data/${encodeURIComponent(key)}`,
      dto,
      withVersion(version),
    );
  }

  deleteCustomData(id: string, key: string, version: string): Observable<AdminEmployeeProfileDetail> {
    return this.http.delete<AdminEmployeeProfileDetail>(
      `${this.apiUrl}/admin/billing/employee-profiles/${id}/data/${encodeURIComponent(key)}`,
      withVersion(version),
    );
  }

  /** Context of the employee for the admin detail page (trust snapshot, account security, activity). */
  getOverview(id: string): Observable<EmployeeProfileOverview> {
    return this.http.get<EmployeeProfileOverview>(`${this.apiUrl}/admin/billing/employee-profiles/${id}/overview`);
  }

  getTrustScore(id: string): Observable<ProfileTrustScore> {
    return this.http.get<ProfileTrustScore>(`${this.apiUrl}/admin/billing/employee-profiles/${id}/trust-score`);
  }

  recomputeTrustScore(id: string): Observable<ProfileTrustScore> {
    return this.http.post<ProfileTrustScore>(
      `${this.apiUrl}/admin/billing/employee-profiles/${id}/trust-score/recompute`,
      {},
    );
  }
}
