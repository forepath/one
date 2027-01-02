import { TestBed } from '@angular/core/testing';

import { configureTab, OWNER } from '../../testing/container-tab.testing';
import { render } from '../../testing/swarm-views.testing';
import { ContainerActionsStore } from '../container-manager-tab/container-actions.store';

import { RemoveButtonComponent } from './remove-button.component';

describe('RemoveButtonComponent', () => {
  const inputs = { type: 'volume', id: 'data', name: 'data' };

  it('asks before it removes', () => {
    const { call } = configureTab({}, true);
    const actions = TestBed.inject(ContainerActionsStore);

    render(RemoveButtonComponent, inputs).el.querySelector('button')?.click();
    expect(actions.confirmation()?.title).toBe('Remove volume');
    actions.confirm();
    expect(call('removeResource')).toHaveBeenCalledWith('volume', 'data');
  });

  it.each([
    [{ inUse: true }, {}, 'In use by containers: remove or recreate them first'],
    [{ owner: OWNER, inUse: true }, {}, 'Managed by Applications. Change it there.'],
    [{}, { pendingAction$: 'volume:data' }, 'Remove'],
  ])('is locked and says why: %j %j', (more, state, title) => {
    configureTab(state, true);

    const button = render(RemoveButtonComponent, { ...inputs, ...more }).el.querySelector('button');

    expect([button?.disabled, button?.title]).toEqual([true, title]);
  });
});
