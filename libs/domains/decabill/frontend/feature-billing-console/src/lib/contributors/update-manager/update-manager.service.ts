import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Environment } from '@forepath/decabill/frontend/util-configuration';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import { Observable } from 'rxjs';

import type {
  UpdateManagerHistoryResponse,
  UpdateManagerOverview,
  UpdateManagerRun,
  UpdateManagerRunDetail,
  UpdateManagerTaskRequest,
} from './update-manager.types';

@Injectable({
  providedIn: 'root',
})
export class UpdateManagerService {
  private readonly http = inject(HttpClient);
  private readonly environment = inject<Environment>(ENVIRONMENT);

  private basePath(subscriptionId: string, itemId: string, adminMode: boolean): string {
    const api = this.environment.billing.urls.restApi;

    return adminMode
      ? `${api}/admin/billing/subscriptions/${subscriptionId}/items/${itemId}/update-manager`
      : `${api}/subscriptions/${subscriptionId}/items/${itemId}/update-manager`;
  }

  /** Package managers, pending updates, held packages, reboot need and automatic updates (read live from the host). */
  getOverview(subscriptionId: string, itemId: string, adminMode = false): Observable<UpdateManagerOverview> {
    return this.http.get<UpdateManagerOverview>(`${this.basePath(subscriptionId, itemId, adminMode)}/overview`);
  }

  getHistory(subscriptionId: string, itemId: string, adminMode = false): Observable<UpdateManagerHistoryResponse> {
    return this.http.get<UpdateManagerHistoryResponse>(`${this.basePath(subscriptionId, itemId, adminMode)}/history`);
  }

  listRuns(subscriptionId: string, itemId: string, adminMode = false): Observable<{ runs: UpdateManagerRun[] }> {
    return this.http.get<{ runs: UpdateManagerRun[] }>(`${this.basePath(subscriptionId, itemId, adminMode)}/runs`);
  }

  getRun(subscriptionId: string, itemId: string, runId: string, adminMode = false): Observable<UpdateManagerRunDetail> {
    return this.http.get<UpdateManagerRunDetail>(
      `${this.basePath(subscriptionId, itemId, adminMode)}/runs/${encodeURIComponent(runId)}`,
    );
  }

  /** Starts a task on the host; the response is the new run. */
  startTask(
    subscriptionId: string,
    itemId: string,
    request: UpdateManagerTaskRequest,
    adminMode = false,
  ): Observable<UpdateManagerRun> {
    const base = this.basePath(subscriptionId, itemId, adminMode);

    switch (request.kind) {
      case 'refresh':
        return this.http.post<UpdateManagerRun>(`${base}/refresh`, request.manager ? { manager: request.manager } : {});
      case 'upgrade':
        return this.http.post<UpdateManagerRun>(`${base}/upgrade`, {
          manager: request.manager,
          scope: request.scope,
          ...(request.scope === 'packages' ? { packages: request.packages ?? [] } : {}),
        });
      case 'install':
        return this.http.post<UpdateManagerRun>(`${base}/packages/install`, {
          manager: request.manager,
          packages: request.packages,
        });
      case 'remove':
        return this.http.post<UpdateManagerRun>(`${base}/packages/remove`, {
          manager: request.manager,
          packages: request.packages,
        });
      case 'hold':
        return this.http.post<UpdateManagerRun>(`${base}/packages/hold`, {
          manager: request.manager,
          packages: request.packages,
          hold: request.hold,
        });
      case 'automatic-updates':
        return this.http.put<UpdateManagerRun>(`${base}/automatic-updates`, { mode: request.mode });
      case 'install-tooling':
        return this.http.post<UpdateManagerRun>(`${base}/tooling/install`, {});
    }
  }

  /** Reboots the server in 15 seconds (the API requires the explicit confirmation the dialog gave). */
  reboot(subscriptionId: string, itemId: string, adminMode = false): Observable<{ scheduledAt: string }> {
    return this.http.post<{ scheduledAt: string }>(`${this.basePath(subscriptionId, itemId, adminMode)}/reboot`, {
      confirm: true,
    });
  }
}
