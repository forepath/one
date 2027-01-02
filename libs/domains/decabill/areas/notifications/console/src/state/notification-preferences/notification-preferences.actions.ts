import type { UserNotificationPreferences } from '@decabill/notifications-api';
import { createActionGroup, emptyProps, props } from '@ngrx/store';

export const NotificationPreferencesActions = createActionGroup({
  source: 'Notification Preferences',
  events: {
    load: emptyProps(),
    loadSuccess: props<{ preferences: UserNotificationPreferences }>(),
    loadFailure: props<{ error: string }>(),
    update: props<{ changes: Partial<UserNotificationPreferences> }>(),
    updateSuccess: props<{ preferences: UserNotificationPreferences }>(),
    updateFailure: props<{ error: string }>(),
    clear: emptyProps(),
  },
});
