import { NotificationPreferencesActions } from './notification-preferences.actions';
import {
  initialNotificationPreferencesState,
  notificationPreferencesReducer,
} from './notification-preferences.reducer';

describe('notificationPreferencesReducer', () => {
  it('stores loads, applies updates optimistically and keeps load and save errors apart', () => {
    const loaded = notificationPreferencesReducer(
      initialNotificationPreferencesState,
      NotificationPreferencesActions.loadSuccess({ preferences: { customerEvents: true } }),
    );
    const saving = notificationPreferencesReducer(
      loaded,
      NotificationPreferencesActions.update({ changes: { customerEvents: false } }),
    );

    expect(saving.preferences).toEqual({ customerEvents: false });
    expect(saving.saving).toBe(true);

    const failed = notificationPreferencesReducer(
      saving,
      NotificationPreferencesActions.updateFailure({ error: 'nope' }),
    );

    expect(failed.saveError).toBe('nope');
    expect(failed.error).toBeNull();
    expect(failed.saving).toBe(false);
    expect(
      notificationPreferencesReducer(
        saving,
        NotificationPreferencesActions.updateSuccess({ preferences: { customerEvents: false } }),
      ).saving,
    ).toBe(false);
    expect(
      notificationPreferencesReducer(loaded, NotificationPreferencesActions.loadFailure({ error: 'x' })).error,
    ).toBe('x');
    expect(notificationPreferencesReducer(loaded, NotificationPreferencesActions.clear())).toEqual(
      initialNotificationPreferencesState,
    );
  });
});
