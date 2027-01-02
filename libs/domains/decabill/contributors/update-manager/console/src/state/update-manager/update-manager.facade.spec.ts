import { TestBed } from '@angular/core/testing';
import { Store } from '@ngrx/store';
import { of } from 'rxjs';

import {
  clearActionError,
  clearUpdateManager,
  enterUpdateManager,
  loadOverview,
  loadRuns,
  reboot,
  select,
  startTask,
} from './update-manager.actions';
import { UpdateManagerFacade } from './update-manager.facade';

describe('UpdateManagerFacade', () => {
  const store = { select: jest.fn(() => of(null)), dispatch: jest.fn() };

  it('turns calls into actions', () => {
    TestBed.configureTestingModule({ providers: [UpdateManagerFacade, { provide: Store, useValue: store }] });

    const facade = TestBed.inject(UpdateManagerFacade);

    facade.enter('sub', 'item', true);
    facade.refresh();
    facade.select({ type: 'run', id: 'run-1' });
    facade.startTask('refresh:all', { kind: 'refresh' });
    facade.reboot();
    facade.dismissActionError();
    facade.clear();

    expect(store.dispatch.mock.calls.map(([action]) => action)).toEqual([
      enterUpdateManager({ subscriptionId: 'sub', itemId: 'item', adminMode: true }),
      loadOverview({}),
      loadRuns({ silent: true }),
      select({ selection: { type: 'run', id: 'run-1' } }),
      startTask({ key: 'refresh:all', request: { kind: 'refresh' } }),
      reboot(),
      clearActionError(),
      clearUpdateManager(),
    ]);
  });
});
