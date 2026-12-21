import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Environment } from '@forepath/decabill/frontend/util-configuration';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import { Observable } from 'rxjs';

import type {
  AdminBackordersListParams,
  AdminBackordersPage,
  AdminBackordersSummary,
} from '../types/admin-backorders.types';

function toParams(values: Record<string, string | number | undefined | null>): HttpParams {
  let params = new HttpParams();

  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      params = params.set(key, String(value).trim());
    }
  }

  return params;
}

/**
 * Administration of backorders (all customers): plan backorders and backordered article orders in one list. The
 * actions use the plan backorder endpoints (`BackordersService`) and the admin article order endpoints
 * (`AdminArticleOrdersService`).
 */
@Injectable({
  providedIn: 'root',
})
export class AdminBackordersService {
  private readonly http = inject(HttpClient);
  private readonly environment = inject<Environment>(ENVIRONMENT);

  private get baseUrl(): string {
    return `${this.environment.billing.urls.restApi}/admin/billing/backorders`;
  }

  /** Oldest first. */
  list(params?: AdminBackordersListParams): Observable<AdminBackordersPage> {
    return this.http.get<AdminBackordersPage>(this.baseUrl, {
      params: toParams({
        kind: params?.kind,
        status: params?.status,
        userId: params?.userId,
        // The API rejects longer searches (400).
        search: params?.search?.trim().slice(0, 200),
        limit: params?.limit,
        offset: params?.offset,
      }),
    });
  }

  summary(): Observable<AdminBackordersSummary> {
    return this.http.get<AdminBackordersSummary>(`${this.baseUrl}/summary`);
  }
}
