import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  Webhook,
  WebhookDeliveries,
  WebhookDelivery,
  WebhookEventType,
  WebhookInput,
} from '@forepath/notification-delivery-api';
import { withVersion } from '@forepath/shared/frontend/util-versions';
import type { Observable } from 'rxjs';

import { WEBHOOKS_ENVIRONMENT } from '../constants/webhooks.tokens';

@Injectable()
export class WebhooksService {
  private readonly http = inject(HttpClient);
  private readonly environment = inject(WEBHOOKS_ENVIRONMENT);
  private readonly url = `${this.environment.apiUrl}/${this.environment.basePath}`;

  list({ search, limit, offset }: { search: string; limit: number; offset: number }): Observable<Webhook[]> {
    const params = new HttpParams({ fromObject: { limit, offset, ...(search ? { search } : {}) } });

    return this.http.get<Webhook[]>(this.url, { params });
  }

  listEventTypes(): Observable<WebhookEventType[]> {
    return this.http.get<WebhookEventType[]>(`${this.url}/event-types`);
  }

  create(webhook: WebhookInput): Observable<Webhook> {
    return this.http.post<Webhook>(this.url, webhook);
  }

  update(id: string, changes: Partial<WebhookInput>, version: string): Observable<Webhook> {
    return this.http.put<Webhook>(`${this.url}/${id}`, changes, withVersion(version));
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${this.url}/${id}`);
  }

  test(id: string): Observable<WebhookDelivery> {
    return this.http.post<WebhookDelivery>(`${this.url}/${id}/test`, {});
  }

  /** The previous secret is valid for the given hours. */
  rotateSecret(id: string, overlapHours: number): Observable<Webhook> {
    return this.http.post<Webhook>(`${this.url}/${id}/rotate-secret`, { overlapHours });
  }

  listDeliveries(id: string, limit: number, offset: number): Observable<WebhookDeliveries> {
    const params = new HttpParams({ fromObject: { limit, offset } });

    return this.http.get<WebhookDeliveries>(`${this.url}/${id}/deliveries`, { params });
  }
}
