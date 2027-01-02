import { TestBed } from '@angular/core/testing';
import { NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';
import { of, Subject, throwError } from 'rxjs';

import { notify } from '../../testing/swarm-views.testing';

import { SwarmActionsStore } from './swarm-actions.store';

const REFUSED = {
  error: {
    code: 'CONTAINER_SWARM_LOCAL_DATA',
    confirm: 'token-1',
    volumes: [{ id: 'vol-1', key: 'db', services: ['shop_db'], serverName: 'web-1' }],
  },
};

describe('SwarmActionsStore', () => {
  let actions: SwarmActionsStore;

  beforeEach(() => {
    jest.clearAllMocks();
    TestBed.configureTestingModule({ providers: [SwarmActionsStore, { provide: NOTIFY, useValue: notify }] });
    actions = TestBed.inject(SwarmActionsStore);
  });

  it('runs one action at a time and tells its outcome', () => {
    const first = new Subject<string>();
    const done = jest.fn();

    actions.run(first, { success: (name) => `Saved ${name}`, done });
    actions.run(of('second'), { success: 'Second' });
    expect(actions.busy()).toBe(true);
    first.next('shop');
    expect([actions.busy(), notify.success.mock.calls]).toEqual([false, [['Saved shop']]]);
    expect(done).toHaveBeenCalledWith('shop');
  });

  it('shows errors, unless they are questions of their own', () => {
    const failed = jest.fn();

    actions.run(
      throwError(() => new Error('down')),
      { failed },
    );
    actions.run(
      throwError(() => REFUSED),
      { asks: () => true, failed },
    );
    expect([notify.error.mock.calls.length, failed.mock.calls.length, actions.busy()]).toEqual([1, 1, false]);
  });

  it('asks before services with local data stop, and again when others are affected', () => {
    const answers = [throwError(() => REFUSED), throwError(() => REFUSED), of(null)];
    const request = jest.fn((_confirm?: string) => answers.shift() ?? of(null));

    actions.runConfirmed(request, { success: 'Drained' });
    expect(actions.localData()).toMatchObject({ volumes: REFUSED.error.volumes, changed: false });
    actions.localData()?.confirm();
    expect(actions.localData()?.changed).toBe(true);
    actions.localData()?.confirm();
    expect(request.mock.calls).toEqual([[undefined], ['token-1'], ['token-1']]);
    expect([notify.success.mock.calls, notify.error.mock.calls]).toEqual([[['Drained']], []]);
  });
});
