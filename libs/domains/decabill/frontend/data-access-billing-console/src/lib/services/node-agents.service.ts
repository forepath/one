import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Environment } from '@forepath/decabill/frontend/util-configuration';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import type { Observable } from 'rxjs';

import type {
  NodeActionPage,
  NodeAgentDetail,
  NodeAgentInstallResult,
  NodeAgentProbeResult,
  NodeAgentSummary,
} from '../types/node-agent.types';

/** Node agent of a service (customer: `nodes:read`; admin mode and actions: `nodes:admin`). */
@Injectable({ providedIn: 'root' })
export class NodeAgentsService {
  private readonly http = inject(HttpClient);
  private readonly environment = inject<Environment>(ENVIRONMENT);

  getDetail(subscriptionId: string, itemId: string, adminMode = false): Observable<NodeAgentDetail> {
    return this.http.get<NodeAgentDetail>(this.url(subscriptionId, itemId, adminMode));
  }

  /** Operation history, newest first; `q` searches operation, status, kind and exit code. */
  getActions(
    subscriptionId: string,
    itemId: string,
    params: { page: number; pageSize: number; q?: string },
    adminMode = false,
  ): Observable<NodeActionPage> {
    let query = new HttpParams().set('page', params.page).set('pageSize', params.pageSize);

    if (params.q?.trim()) query = query.set('q', params.q.trim());

    return this.http.get<NodeActionPage>(`${this.url(subscriptionId, itemId, adminMode)}/actions`, { params: query });
  }

  revoke(subscriptionId: string, itemId: string): Observable<NodeAgentSummary> {
    return this.http.post<NodeAgentSummary>(`${this.url(subscriptionId, itemId, true)}/revoke`, {});
  }

  install(subscriptionId: string, itemId: string): Observable<NodeAgentInstallResult> {
    return this.http.post<NodeAgentInstallResult>(`${this.url(subscriptionId, itemId, true)}/install`, {});
  }

  probe(subscriptionId: string, itemId: string): Observable<NodeAgentProbeResult> {
    return this.http.post<NodeAgentProbeResult>(`${this.url(subscriptionId, itemId, true)}/probe`, {});
  }

  update(subscriptionId: string, itemId: string): Observable<{ actionId: string }> {
    return this.http.post<{ actionId: string }>(`${this.url(subscriptionId, itemId, true)}/update`, {});
  }

  private url(subscriptionId: string, itemId: string, adminMode: boolean): string {
    const api = this.environment.billing.urls.restApi;
    const path = `subscriptions/${encodeURIComponent(subscriptionId)}/items/${encodeURIComponent(itemId)}/node-agent`;

    return adminMode ? `${api}/admin/billing/${path}` : `${api}/${path}`;
  }
}
