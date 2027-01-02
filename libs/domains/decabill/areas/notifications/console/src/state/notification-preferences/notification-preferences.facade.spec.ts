import { TestBed } from '@angular/core/testing';
import { Store } from '@ngrx/store';
import { of } from 'rxjs';

import { NotificationPreferencesActions } from './notification-preferences.actions';
import { NotificationPreferencesFacade } from './notification-preferences.facade';

describe('NotificationPreferencesFacade', () => {
  it('sends the actions', () => {
    const dispatch = jest.fn();

    TestBed.configureTestingModule({
      providers: [NotificationPreferencesFacade, { provide: Store, useValue: { dispatch, select: () => of(null) } }],
    });
    const facade = TestBed.inject(NotificationPreferencesFacade);

    facade.load();
    facade.update({ customerEvents: false });
    facade.clear();

    expect(dispatch.mock.calls.map(([action]) => action)).toEqual([
      NotificationPreferencesActions.load(),
      NotificationPreferencesActions.update({ changes: { customerEvents: false } }),
      NotificationPreferencesActions.clear(),
    ]);
  });
});
