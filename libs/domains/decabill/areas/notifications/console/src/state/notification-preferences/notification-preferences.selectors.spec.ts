import {
  initialNotificationPreferencesState,
  NOTIFICATION_PREFERENCES_FEATURE_KEY,
} from './notification-preferences.reducer';
import {
  selectNotificationPreferences,
  selectNotificationPreferencesLoading,
  selectNotificationPreferencesSaveError,
  selectNotificationPreferencesSaving,
} from './notification-preferences.selectors';

describe('notification preferences selectors', () => {
  it('read the parts of the state', () => {
    const preferences = { customerEvents: true };
    const root = {
      [NOTIFICATION_PREFERENCES_FEATURE_KEY]: {
        ...initialNotificationPreferencesState,
        preferences,
        loading: true,
        saveError: 'No',
      },
    };

    expect(selectNotificationPreferences(root)).toBe(preferences);
    expect(selectNotificationPreferencesLoading(root)).toBe(true);
    expect(selectNotificationPreferencesSaving(root)).toBe(false);
    expect(selectNotificationPreferencesSaveError(root)).toBe('No');
  });
});
