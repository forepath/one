import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { EMPTY, type Observable } from 'rxjs';

import { NOTIFICATION_CENTER_ENVIRONMENT } from '../tokens/notification-center-environment';
import type { StoredNotificationPage } from '../types/notification-center.types';

/** Stored notifications of the signed-in user (history, read state). No-op without `apiUrl` in the environment. */
@Injectable({
  providedIn: 'root',
})
export class NotificationHistoryService {
  private readonly http = inject(HttpClient, { optional: true });
  private readonly environment = inject(NOTIFICATION_CENTER_ENVIRONMENT, { optional: true });

  /** Whether the console has a history endpoint. */
  isEnabled(): boolean {
    return !!this.http && !!this.environment?.apiUrl;
  }

  list(options: { limit?: number; before?: string | null } = {}): Observable<StoredNotificationPage> {
    let params = new HttpParams().set('limit', String(options.limit ?? 200));

    if (options.before) {
      params = params.set('before', options.before);
    }

    return this.http && this.isEnabled() ? this.http.get<StoredNotificationPage>(this.url(), { params }) : EMPTY;
  }

  markRead(change: { ids?: string[]; all?: boolean }): Observable<void> {
    return this.http && this.isEnabled() ? this.http.post<void>(`${this.url()}/read`, change) : EMPTY;
  }

  remove(id: string): Observable<void> {
    return this.http && this.isEnabled() ? this.http.delete<void>(`${this.url()}/${encodeURIComponent(id)}`) : EMPTY;
  }

  clear(): Observable<void> {
    return this.http && this.isEnabled() ? this.http.delete<void>(this.url()) : EMPTY;
  }

  private url(): string {
    const base = (this.environment?.apiUrl ?? '').replace(/\/$/, '');
    const path = (this.environment?.historyPath ?? 'in-app-notifications').replace(/^\//, '');

    return `${base}/${path}`;
  }
}
