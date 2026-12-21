import { Injectable, inject } from '@angular/core';
import { Store } from '@ngrx/store';

import type { UpdateNotificationPreferencesDto } from '../../types/notification-preferences.types';

import {
  clearNotificationPreferences,
  loadNotificationPreferences,
  updateNotificationPreferences,
} from './notification-preferences.actions';
import {
  selectNotificationPreferences,
  selectNotificationPreferencesLoading,
  selectNotificationPreferencesSaveError,
  selectNotificationPreferencesSaving,
} from './notification-preferences.selectors';

/** Own live-notification preferences of the signed-in admin / manager ("Customer events" switch). */
@Injectable({ providedIn: 'root' })
export class NotificationPreferencesFacade {
  private readonly store = inject(Store);

  readonly preferences$ = this.store.select(selectNotificationPreferences);
  readonly loading$ = this.store.select(selectNotificationPreferencesLoading);
  readonly saving$ = this.store.select(selectNotificationPreferencesSaving);
  readonly saveError$ = this.store.select(selectNotificationPreferencesSaveError);

  load(): void {
    this.store.dispatch(loadNotificationPreferences());
  }

  update(changes: UpdateNotificationPreferencesDto): void {
    this.store.dispatch(updateNotificationPreferences({ changes }));
  }

  clear(): void {
    this.store.dispatch(clearNotificationPreferences());
  }
}
