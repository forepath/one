import { TestBed } from '@angular/core/testing';
import { provideMockActions } from '@ngrx/effects/testing';
import { Observable, of, throwError } from 'rxjs';

import { NotificationPreferencesService } from '../../services/notification-preferences.service';

import { NotificationPreferencesActions } from './notification-preferences.actions';
import { notificationPreferencesEffects } from './notification-preferences.effects';

describe('notificationPreferencesEffects', () => {
  let actions$: Observable<unknown>;
  let service: { get: jest.Mock; update: jest.Mock };

  beforeEach(() => {
    service = { get: jest.fn(), update: jest.fn() };
    TestBed.configureTestingModule({
      providers: [provideMockActions(() => actions$), { provide: NotificationPreferencesService, useValue: service }],
    });
  });

  it('loads the own preferences', (done) => {
    service.get.mockReturnValue(of({ customerEvents: true }));
    actions$ = of(NotificationPreferencesActions.load());

    TestBed.runInInjectionContext(() => {
      notificationPreferencesEffects.load(actions$ as never, service as never).subscribe((action) => {
        expect(action).toEqual(NotificationPreferencesActions.loadSuccess({ preferences: { customerEvents: true } }));
        done();
      });
    });
  });

  it('saves changes and maps errors', (done) => {
    service.update.mockReturnValue(throwError(() => new Error('forbidden')));
    actions$ = of(NotificationPreferencesActions.update({ changes: { customerEvents: false } }));

    TestBed.runInInjectionContext(() => {
      notificationPreferencesEffects.update(actions$ as never, service as never).subscribe((action) => {
        expect(service.update).toHaveBeenCalledWith({ customerEvents: false });
        expect(action).toEqual(NotificationPreferencesActions.updateFailure({ error: 'forbidden' }));
        done();
      });
    });
  });

  it('reloads after a failed save (reverts the switch)', (done) => {
    actions$ = of(NotificationPreferencesActions.updateFailure({ error: 'x' }));

    TestBed.runInInjectionContext(() => {
      notificationPreferencesEffects.reloadAfterFailure(actions$ as never).subscribe((action) => {
        expect(action).toEqual(NotificationPreferencesActions.load());
        done();
      });
    });
  });
});
