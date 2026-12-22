import { TestBed } from '@angular/core/testing';
import { provideMockActions } from '@ngrx/effects/testing';
import { Observable, of, throwError } from 'rxjs';

import { NotificationPreferencesService } from '../../services/notification-preferences.service';

import {
  clearNotificationPreferences,
  loadNotificationPreferences,
  loadNotificationPreferencesFailure,
  loadNotificationPreferencesSuccess,
  updateNotificationPreferences,
  updateNotificationPreferencesFailure,
  updateNotificationPreferencesSuccess,
} from './notification-preferences.actions';
import {
  loadNotificationPreferences$,
  reloadNotificationPreferencesAfterFailure$,
  updateNotificationPreferences$,
} from './notification-preferences.effects';
import {
  initialNotificationPreferencesState,
  notificationPreferencesReducer,
} from './notification-preferences.reducer';

describe('notificationPreferences state', () => {
  it('stores loads, applies updates optimistically and keeps load and save errors apart', () => {
    const loaded = notificationPreferencesReducer(
      initialNotificationPreferencesState,
      loadNotificationPreferencesSuccess({ preferences: { customerEvents: true } }),
    );
    const saving = notificationPreferencesReducer(
      loaded,
      updateNotificationPreferences({ changes: { customerEvents: false } }),
    );

    expect(saving.preferences).toEqual({ customerEvents: false });
    expect(saving.saving).toBe(true);

    const failed = notificationPreferencesReducer(saving, updateNotificationPreferencesFailure({ error: 'nope' }));

    expect(failed.saveError).toBe('nope');
    expect(failed.error).toBeNull();
    expect(failed.saving).toBe(false);
    expect(
      notificationPreferencesReducer(
        saving,
        updateNotificationPreferencesSuccess({ preferences: { customerEvents: false } }),
      ).saving,
    ).toBe(false);
    expect(notificationPreferencesReducer(loaded, loadNotificationPreferencesFailure({ error: 'x' })).error).toBe('x');
    expect(notificationPreferencesReducer(loaded, clearNotificationPreferences())).toEqual(
      initialNotificationPreferencesState,
    );
  });

  describe('effects', () => {
    let actions$: Observable<unknown>;
    let service: { getOwn: jest.Mock; updateOwn: jest.Mock };

    beforeEach(() => {
      service = { getOwn: jest.fn(), updateOwn: jest.fn() };
      TestBed.configureTestingModule({
        providers: [provideMockActions(() => actions$), { provide: NotificationPreferencesService, useValue: service }],
      });
    });

    it('loads the own preferences', (done) => {
      service.getOwn.mockReturnValue(of({ customerEvents: true }));
      actions$ = of(loadNotificationPreferences());

      TestBed.runInInjectionContext(() => {
        loadNotificationPreferences$(actions$ as never, service as never).subscribe((action) => {
          expect(action).toEqual(loadNotificationPreferencesSuccess({ preferences: { customerEvents: true } }));
          done();
        });
      });
    });

    it('saves changes and maps errors', (done) => {
      service.updateOwn.mockReturnValue(throwError(() => new Error('forbidden')));
      actions$ = of(updateNotificationPreferences({ changes: { customerEvents: false } }));

      TestBed.runInInjectionContext(() => {
        updateNotificationPreferences$(actions$ as never, service as never).subscribe((action) => {
          expect(service.updateOwn).toHaveBeenCalledWith({ customerEvents: false });
          expect(action).toEqual(updateNotificationPreferencesFailure({ error: 'forbidden' }));
          done();
        });
      });
    });

    it('reloads after a failed save (reverts the switch)', (done) => {
      actions$ = of(updateNotificationPreferencesFailure({ error: 'x' }));

      TestBed.runInInjectionContext(() => {
        reloadNotificationPreferencesAfterFailure$(actions$ as never).subscribe((action) => {
          expect(action).toEqual(loadNotificationPreferences());
          done();
        });
      });
    });
  });
});
