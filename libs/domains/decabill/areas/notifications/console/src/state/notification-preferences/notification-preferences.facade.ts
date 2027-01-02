import { Injectable, inject } from '@angular/core';
import type { UserNotificationPreferences } from '@decabill/notifications-api';
import { Store } from '@ngrx/store';

import { NotificationPreferencesActions } from './notification-preferences.actions';
import {
  selectNotificationPreferences,
  selectNotificationPreferencesLoading,
  selectNotificationPreferencesSaveError,
  selectNotificationPreferencesSaving,
} from './notification-preferences.selectors';

/** Own live-notification preferences of the signed-in admin / manager ("Customer events" switch). */
@Injectable()
export class NotificationPreferencesFacade {
  private readonly store = inject(Store);

  readonly preferences$ = this.store.select(selectNotificationPreferences);
  readonly loading$ = this.store.select(selectNotificationPreferencesLoading);
  readonly saving$ = this.store.select(selectNotificationPreferencesSaving);
  readonly saveError$ = this.store.select(selectNotificationPreferencesSaveError);

  load(): void {
    this.store.dispatch(NotificationPreferencesActions.load());
  }

  update(changes: Partial<UserNotificationPreferences>): void {
    this.store.dispatch(NotificationPreferencesActions.update({ changes }));
  }

  clear(): void {
    this.store.dispatch(NotificationPreferencesActions.clear());
  }
}
