import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Environment } from '@forepath/decabill/frontend/util-configuration';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import { Observable } from 'rxjs';

import type {
  AdminProjectDetailResponse,
  AdminProjectTripResponse,
  AdminProjectsListParams,
  BillProjectTimeDto,
  BillProjectTimeResponse,
  CreateAdminProjectDto,
  PaginatedAdminProjectsResponse,
  PaginatedProjectTripsResponse,
  ProjectResponse,
  ProjectUnbilledTimeBoundsResponse,
  ProjectEffortReportRequestDto,
  UpdateAdminProjectDto,
} from '../types/projects.types';
import type { SpoolJob } from '../types/spooler.types';

import { AdminSpoolerService } from './admin-spooler.service';

@Injectable({
  providedIn: 'root',
})
export class AdminProjectsService {
  private readonly http = inject(HttpClient);
  private readonly spooler = inject(AdminSpoolerService);
  private readonly environment = inject<Environment>(ENVIRONMENT);

  private get apiUrl(): string {
    return this.environment.billing.urls.restApi;
  }

  list(params?: AdminProjectsListParams): Observable<PaginatedAdminProjectsResponse> {
    let httpParams = new HttpParams();

    if (params?.limit != null) httpParams = httpParams.set('limit', String(params.limit));

    if (params?.offset != null) httpParams = httpParams.set('offset', String(params.offset));

    if (params?.search?.trim()) httpParams = httpParams.set('search', params.search.trim());

    if (params?.userId) httpParams = httpParams.set('userId', params.userId);

    return this.http.get<PaginatedAdminProjectsResponse>(`${this.apiUrl}/admin/billing/projects`, {
      params: httpParams,
    });
  }

  getById(projectId: string): Observable<AdminProjectDetailResponse> {
    return this.http.get<AdminProjectDetailResponse>(`${this.apiUrl}/admin/billing/projects/${projectId}`);
  }

  create(dto: CreateAdminProjectDto): Observable<ProjectResponse> {
    return this.http.post<ProjectResponse>(`${this.apiUrl}/admin/billing/projects`, dto);
  }

  update(projectId: string, dto: UpdateAdminProjectDto): Observable<ProjectResponse> {
    return this.http.post<ProjectResponse>(`${this.apiUrl}/admin/billing/projects/${projectId}`, dto);
  }

  delete(projectId: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/admin/billing/projects/${projectId}`);
  }

  /** Bill effort: unbilled time entries and billable business trips of the range on one invoice. */
  billEffort(projectId: string, dto: BillProjectTimeDto): Observable<BillProjectTimeResponse> {
    return this.http.post<BillProjectTimeResponse>(
      `${this.apiUrl}/admin/billing/projects/${projectId}/bill-effort`,
      dto,
    );
  }

  /** Default range of the bill effort modal (unbilled time entries and billable trips). */
  getUnbilledEffortBounds(projectId: string): Observable<ProjectUnbilledTimeBoundsResponse> {
    return this.http.get<ProjectUnbilledTimeBoundsResponse>(
      `${this.apiUrl}/admin/billing/projects/${projectId}/unbilled-effort-bounds`,
    );
  }

  /** Business trips of the project in the fleet logbook (full admin detail). */
  listTrips(
    projectId: string,
    params?: { limit?: number; offset?: number; search?: string },
  ): Observable<PaginatedProjectTripsResponse<AdminProjectTripResponse>> {
    let httpParams = new HttpParams().set('projectId', projectId).set('tripStatus', 'active');

    if (params?.limit != null) httpParams = httpParams.set('limit', String(params.limit));

    if (params?.offset != null) httpParams = httpParams.set('offset', String(params.offset));

    if (params?.search?.trim()) httpParams = httpParams.set('search', params.search.trim());

    return this.http.get<PaginatedProjectTripsResponse<AdminProjectTripResponse>>(
      `${this.apiUrl}/admin/billing/vehicle-trips`,
      { params: httpParams },
    );
  }

  /** Effort report PDF, rendered by the spooler (the job and its file stay on the Spooler page). */
  generateEffortReport(projectId: string, dto: ProjectEffortReportRequestDto): Observable<Blob> {
    return this.spooler.spoolAndDownload(
      this.http.post<SpoolJob>(`${this.apiUrl}/admin/billing/projects/${projectId}/effort-report/spool`, dto),
    );
  }
}
