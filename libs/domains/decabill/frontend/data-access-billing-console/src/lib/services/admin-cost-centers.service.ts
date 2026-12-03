import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Environment } from '@forepath/decabill/frontend/util-configuration';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import type { Observable } from 'rxjs';

import type {
  CostCenterAllocationKey,
  CostCenterAllocationKeyInput,
  CostCenterAllocationPreview,
  CostCenterAllocationRunsPage,
  CostCenterAssignmentCoverage,
  CostCenterAssignmentInput,
  CostCenterAssignmentTargetsPage,
  CostCenterAssignmentTargetsParams,
  CostCenterBookingsPage,
  CostCenterBookingsParams,
  CostCenterBudgetInput,
  CostCenterCatchUpResult,
  CostCenterDetail,
  CostCenter,
  CostCenterInput,
  CostCenterListItem,
  CostCenterListParams,
  CostCenterRange,
  CostCenterReallocationInput,
  CostCenterStatistics,
  CostCenterStatisticsParams,
  CostCenterSummary,
  CostCenterViewTenant,
} from '../types/cost-centers.types';
import type { SpoolJob } from '../types/spooler.types';

import { AdminSpoolerService } from './admin-spooler.service';

type QueryValue = string | number | boolean | null | undefined;

function toParams(values: Record<string, QueryValue>): HttpParams {
  let params = new HttpParams();

  for (const [key, value] of Object.entries(values)) {
    if (value === null || value === undefined) continue;

    const text = typeof value === 'string' ? value.trim() : String(value);

    if (text !== '') params = params.set(key, text);
  }

  return params;
}

/** JSON body with the same values `toParams` would send (empty values left out). */
function toBody(values: Record<string, QueryValue>): Record<string, string | number | boolean> {
  const body: Record<string, string | number | boolean> = {};

  for (const [key, value] of Object.entries(values)) {
    if (value === null || value === undefined) continue;

    const normalized = typeof value === 'string' ? value.trim() : value;

    if (normalized !== '') body[key] = normalized;
  }

  return body;
}

/** Body of a write: the viewed tenant is sent as `viewTenantId` (another tenant needs global views). */
function withTenant<T extends object>(body: T, viewTenantId: CostCenterViewTenant): T & { viewTenantId?: string } {
  return viewTenantId ? { ...body, viewTenantId } : body;
}

/**
 * Admin cost accounting API (`/admin/billing/cost-centers`, scope `cost_centers:admin`). Reads accept `viewTenantId`
 * (another tenant or `all`); writes accept another tenant only.
 */
@Injectable({
  providedIn: 'root',
})
export class AdminCostCentersService {
  private readonly http = inject(HttpClient);
  private readonly spooler = inject(AdminSpoolerService);
  private readonly environment = inject<Environment>(ENVIRONMENT);

  private get baseUrl(): string {
    return `${this.environment.billing.urls.restApi}/admin/billing/cost-centers`;
  }

  // ---- Reads ----

  list(params: CostCenterListParams = {}, viewTenantId?: CostCenterViewTenant): Observable<CostCenterListItem[]> {
    return this.http.get<CostCenterListItem[]>(this.baseUrl, {
      params: toParams({ ...params, viewTenantId }),
    });
  }

  get(id: string, viewTenantId?: CostCenterViewTenant): Observable<CostCenterDetail> {
    return this.http.get<CostCenterDetail>(`${this.baseUrl}/${encodeURIComponent(id)}`, {
      params: toParams({ viewTenantId }),
    });
  }

  summary(range: CostCenterRange, viewTenantId?: CostCenterViewTenant): Observable<CostCenterSummary> {
    return this.http.get<CostCenterSummary>(`${this.baseUrl}/summary`, {
      params: toParams({ ...range, viewTenantId }),
    });
  }

  statistics(
    params: CostCenterStatisticsParams,
    viewTenantId?: CostCenterViewTenant,
  ): Observable<CostCenterStatistics> {
    return this.http.get<CostCenterStatistics>(`${this.baseUrl}/statistics`, {
      params: toParams({ ...params, viewTenantId }),
    });
  }

  listBookings(
    params: CostCenterBookingsParams,
    viewTenantId?: CostCenterViewTenant,
  ): Observable<CostCenterBookingsPage> {
    return this.http.get<CostCenterBookingsPage>(`${this.baseUrl}/bookings`, {
      params: toParams({ ...params, viewTenantId }),
    });
  }

  exportBookings(params: CostCenterBookingsParams, viewTenantId?: CostCenterViewTenant): Observable<Blob> {
    const { limit: _limit, offset: _offset, ...filters } = params;

    return this.spooler.spoolAndDownload(
      this.http.post<SpoolJob>(`${this.baseUrl}/bookings/export/spool`, toBody({ ...filters, viewTenantId })),
    );
  }

  listAssignmentTargets(
    params: CostCenterAssignmentTargetsParams,
    viewTenantId?: CostCenterViewTenant,
  ): Observable<CostCenterAssignmentTargetsPage> {
    return this.http.get<CostCenterAssignmentTargetsPage>(`${this.baseUrl}/assignment-targets`, {
      params: toParams({ ...params, viewTenantId: viewTenantId === 'all' ? undefined : viewTenantId }),
    });
  }

  assignmentCoverage(viewTenantId?: CostCenterViewTenant): Observable<CostCenterAssignmentCoverage[]> {
    return this.http.get<CostCenterAssignmentCoverage[]>(`${this.baseUrl}/assignment-targets/coverage`, {
      params: toParams({ viewTenantId: viewTenantId === 'all' ? undefined : viewTenantId }),
    });
  }

  listAllocationKeys(viewTenantId?: CostCenterViewTenant): Observable<CostCenterAllocationKey[]> {
    return this.http.get<CostCenterAllocationKey[]>(`${this.baseUrl}/allocation-keys`, {
      params: toParams({ viewTenantId }),
    });
  }

  listAllocationRuns(
    params: { keyId?: string; limit?: number; offset?: number },
    viewTenantId?: CostCenterViewTenant,
  ): Observable<CostCenterAllocationRunsPage> {
    return this.http.get<CostCenterAllocationRunsPage>(`${this.baseUrl}/allocation-runs`, {
      params: toParams({ ...params, viewTenantId }),
    });
  }

  // ---- Writes ----

  create(dto: CostCenterInput, viewTenantId?: CostCenterViewTenant): Observable<CostCenter> {
    return this.http.post<CostCenter>(this.baseUrl, withTenant(dto, viewTenantId));
  }

  update(id: string, dto: CostCenterInput, viewTenantId?: CostCenterViewTenant): Observable<CostCenter> {
    return this.http.post<CostCenter>(`${this.baseUrl}/${encodeURIComponent(id)}`, withTenant(dto, viewTenantId));
  }

  delete(id: string, viewTenantId?: CostCenterViewTenant): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${encodeURIComponent(id)}`, { params: toParams({ viewTenantId }) });
  }

  saveBudget(
    id: string,
    year: number,
    dto: CostCenterBudgetInput,
    viewTenantId?: CostCenterViewTenant,
  ): Observable<CostCenterDetail> {
    return this.http.put<CostCenterDetail>(
      `${this.baseUrl}/${encodeURIComponent(id)}/budgets/${year}`,
      withTenant(dto, viewTenantId),
    );
  }

  deleteBudget(id: string, year: number, viewTenantId?: CostCenterViewTenant): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${encodeURIComponent(id)}/budgets/${year}`, {
      params: toParams({ viewTenantId }),
    });
  }

  setAssignment(dto: CostCenterAssignmentInput, viewTenantId?: CostCenterViewTenant): Observable<unknown> {
    return this.http.post(`${this.baseUrl}/assignments`, withTenant(dto, viewTenantId));
  }

  reallocate(dto: CostCenterReallocationInput, viewTenantId?: CostCenterViewTenant): Observable<{ groupId: string }> {
    return this.http.post<{ groupId: string }>(`${this.baseUrl}/reallocations`, withTenant(dto, viewTenantId));
  }

  reverseReallocation(groupId: string, viewTenantId?: CostCenterViewTenant): Observable<{ groupId: string }> {
    return this.http.post<{ groupId: string }>(
      `${this.baseUrl}/reallocations/${encodeURIComponent(groupId)}/reverse`,
      withTenant({}, viewTenantId),
    );
  }

  sync(viewTenantId?: CostCenterViewTenant): Observable<{ result: CostCenterCatchUpResult | null }> {
    return this.http.post<{ result: CostCenterCatchUpResult | null }>(
      `${this.baseUrl}/sync`,
      withTenant({}, viewTenantId),
    );
  }

  rebuild(
    range: CostCenterRange,
    viewTenantId?: CostCenterViewTenant,
  ): Observable<{ removed: number; result: CostCenterCatchUpResult | null }> {
    return this.http.post<{ removed: number; result: CostCenterCatchUpResult | null }>(
      `${this.baseUrl}/rebuild`,
      withTenant(range, viewTenantId),
    );
  }

  createAllocationKey(
    dto: CostCenterAllocationKeyInput,
    viewTenantId?: CostCenterViewTenant,
  ): Observable<{ id: string }> {
    return this.http.post<{ id: string }>(`${this.baseUrl}/allocation-keys`, withTenant(dto, viewTenantId));
  }

  updateAllocationKey(
    id: string,
    dto: CostCenterAllocationKeyInput,
    viewTenantId?: CostCenterViewTenant,
  ): Observable<{ id: string }> {
    return this.http.post<{ id: string }>(
      `${this.baseUrl}/allocation-keys/${encodeURIComponent(id)}`,
      withTenant(dto, viewTenantId),
    );
  }

  deleteAllocationKey(id: string, viewTenantId?: CostCenterViewTenant): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/allocation-keys/${encodeURIComponent(id)}`, {
      params: toParams({ viewTenantId }),
    });
  }

  previewAllocation(
    id: string,
    period: string,
    viewTenantId?: CostCenterViewTenant,
  ): Observable<CostCenterAllocationPreview> {
    return this.http.post<CostCenterAllocationPreview>(
      `${this.baseUrl}/allocation-keys/${encodeURIComponent(id)}/preview`,
      withTenant({ period }, viewTenantId),
    );
  }

  runAllocation(
    id: string,
    period: string,
    viewTenantId?: CostCenterViewTenant,
  ): Observable<{ runId: string; baseAmount: number } | null> {
    return this.http.post<{ runId: string; baseAmount: number } | null>(
      `${this.baseUrl}/allocation-keys/${encodeURIComponent(id)}/run`,
      withTenant({ period }, viewTenantId),
    );
  }

  reverseAllocationRun(id: string, viewTenantId?: CostCenterViewTenant): Observable<void> {
    return this.http.post<void>(
      `${this.baseUrl}/allocation-runs/${encodeURIComponent(id)}/reverse`,
      withTenant({}, viewTenantId),
    );
  }
}
