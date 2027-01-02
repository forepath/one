import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { UserNotificationPreferences } from '@decabill/notifications-api';
import { ENVIRONMENT, type Environment } from '@forepath/decabill/frontend/util-configuration';
import type { Observable } from 'rxjs';

/** What the signed-in administrator or manager wants to see. */
@Injectable()
export class NotificationPreferencesService {
  private readonly http = inject(HttpClient);
  private readonly environment = inject<Environment>(ENVIRONMENT);
  private readonly url = `${this.environment.billing.urls.restApi}/notification-preferences`;

  get(): Observable<UserNotificationPreferences> {
    return this.http.get<UserNotificationPreferences>(this.url);
  }

  update(changes: Partial<UserNotificationPreferences>): Observable<UserNotificationPreferences> {
    return this.http.patch<UserNotificationPreferences>(this.url, changes);
  }
}
