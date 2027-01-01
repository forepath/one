import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { Environment } from '@forepath/decabill/frontend/util-configuration';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import { catchError, type Observable, of } from 'rxjs';

import type { AlertThreshold } from './alert-thresholds.utils';

/** Threshold lines of the Alerts add-on. They are an addition to the charts: without them the charts stay as they are. */
@Injectable({ providedIn: 'root' })
export class AlertThresholdsService {
  private readonly http = inject(HttpClient);
  private readonly environment = inject<Environment>(ENVIRONMENT);

  /** Empty when the service does not use the add-on or the request fails. */
  thresholds(subscriptionId: string, itemId: string, adminMode: boolean): Observable<AlertThreshold[]> {
    const api = this.environment.billing.urls.restApi;
    const root = adminMode ? `${api}/admin/billing` : api;
    const item = `${root}/subscriptions/${encodeURIComponent(subscriptionId)}/items/${encodeURIComponent(itemId)}`;

    return this.http.get<AlertThreshold[]>(`${item}/alert-manager/thresholds`).pipe(catchError(() => of([])));
  }
}
