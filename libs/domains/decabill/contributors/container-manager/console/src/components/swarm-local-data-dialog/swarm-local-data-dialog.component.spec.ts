import { TestBed } from '@angular/core/testing';
import { NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';

import { notify, render } from '../../testing/swarm-views.testing';

import { SwarmActionsStore } from './swarm-actions.store';
import { SwarmLocalDataDialogComponent } from './swarm-local-data-dialog.component';

describe('SwarmLocalDataDialogComponent', () => {
  const volumes = [{ id: 'vol-1', key: 'db', stack: 'shop', services: ['shop_db'], serverName: 'web-1' }];
  const open = (changed = false) => {
    TestBed.configureTestingModule({ providers: [SwarmActionsStore, { provide: NOTIFY, useValue: notify }] });

    const actions = TestBed.inject(SwarmActionsStore);
    const confirm = jest.fn();

    actions.localData.set({ volumes, changed, confirm } as never);

    return { actions, confirm, ...render(SwarmLocalDataDialogComponent) };
  };

  it('lists what stops and goes on once it is confirmed', () => {
    const { actions, confirm, page } = open();

    expect(document.querySelector('[data-testid="container-swarm-local-data-volume"]')?.textContent).toContain('db');
    expect(page.message()).toBe(page.t.text);
    page.confirm();
    expect(confirm).toHaveBeenCalled();
    expect(actions.localData()).toBeNull();
  });

  it('says when the list is another one, and does nothing when it is closed', () => {
    const { actions, confirm, page } = open(true);

    expect(page.message()).toContain('have changed in the meantime');
    page.close(false);
    expect(actions.localData()).toBeNull();
    expect(confirm).not.toHaveBeenCalled();
  });
});
