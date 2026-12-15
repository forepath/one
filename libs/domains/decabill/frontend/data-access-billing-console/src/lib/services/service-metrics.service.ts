import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Environment } from '@forepath/decabill/frontend/util-configuration';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import type { Observable } from 'rxjs';

import type { MetricRange, ServiceMetricsResponse } from '../types/service-metrics.types';

/** Standard metric charts of a service (customer: `subscriptions:read`; admin mode: `subscriptions:admin`). */
@Injectable({ providedIn: 'root' })
export class ServiceMetricsService {
  private readonly http = inject(HttpClient);
  private readonly environment = inject<Environment>(ENVIRONMENT);

  getMetrics(
    subscriptionId: string,
    itemId: string,
    range: MetricRange,
    adminMode = false,
  ): Observable<ServiceMetricsResponse> {
    const api = this.environment.billing.urls.restApi;
    const path = `subscriptions/${encodeURIComponent(subscriptionId)}/items/${encodeURIComponent(itemId)}/metrics`;

    return this.http.get<ServiceMetricsResponse>(adminMode ? `${api}/admin/billing/${path}` : `${api}/${path}`, {
      params: new HttpParams().set('range', range),
    });
  }
}
