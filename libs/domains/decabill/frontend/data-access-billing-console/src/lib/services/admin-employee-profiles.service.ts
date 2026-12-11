import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Environment } from '@forepath/decabill/frontend/util-configuration';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import { Observable } from 'rxjs';

import type { ListParams } from '../types/billing.types';
import type {
  AddEmployeeProfileCustomDataDto,
  AdminEmployeeProfileDetail,
  CreateAdminEmployeeProfileDto,
  EmployeeProfileResponse,
  PaginatedAdminEmployeeProfilesResponse,
  EmployeeProfileDto,
  RevalueEmployeeCostsDto,
  RevalueEmployeeCostsResponse,
  UpdateEmployeeProfileCustomDataDto,
} from '../types/employees.types';

@Injectable({
  providedIn: 'root',
})
export class AdminEmployeeProfilesService {
  private readonly http = inject(HttpClient);
  private readonly environment = inject<Environment>(ENVIRONMENT);

  private get apiUrl(): string {
    return this.environment.billing.urls.restApi;
  }

  list(params?: ListParams): Observable<PaginatedAdminEmployeeProfilesResponse> {
    let httpParams = new HttpParams();

    if (params?.limit != null) httpParams = httpParams.set('limit', String(params.limit));

    if (params?.offset != null) httpParams = httpParams.set('offset', String(params.offset));

    if (params?.search?.trim()) httpParams = httpParams.set('search', params.search.trim());

    return this.http.get<PaginatedAdminEmployeeProfilesResponse>(`${this.apiUrl}/admin/billing/employee-profiles`, {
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

  update(id: string, dto: EmployeeProfileDto): Observable<AdminEmployeeProfileDetail> {
    return this.http.post<AdminEmployeeProfileDetail>(`${this.apiUrl}/admin/billing/employee-profiles/${id}`, dto);
  }

  /** Values the employee's project hours and trips of a period again at the current internal rate. */
  revalue(id: string, dto: RevalueEmployeeCostsDto): Observable<RevalueEmployeeCostsResponse> {
    return this.http.post<RevalueEmployeeCostsResponse>(
      `${this.apiUrl}/admin/billing/employee-profiles/${id}/revalue`,
      dto,
    );
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/admin/billing/employee-profiles/${id}`);
  }

  addCustomData(id: string, dto: AddEmployeeProfileCustomDataDto): Observable<AdminEmployeeProfileDetail> {
    return this.http.post<AdminEmployeeProfileDetail>(`${this.apiUrl}/admin/billing/employee-profiles/${id}/data`, dto);
  }

  updateCustomData(
    id: string,
    key: string,
    dto: UpdateEmployeeProfileCustomDataDto,
  ): Observable<AdminEmployeeProfileDetail> {
    return this.http.post<AdminEmployeeProfileDetail>(
      `${this.apiUrl}/admin/billing/employee-profiles/${id}/data/${encodeURIComponent(key)}`,
      dto,
    );
  }

  deleteCustomData(id: string, key: string): Observable<AdminEmployeeProfileDetail> {
    return this.http.delete<AdminEmployeeProfileDetail>(
      `${this.apiUrl}/admin/billing/employee-profiles/${id}/data/${encodeURIComponent(key)}`,
    );
  }
}
