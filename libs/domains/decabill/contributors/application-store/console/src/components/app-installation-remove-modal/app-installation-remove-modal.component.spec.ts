import { throwError } from 'rxjs';

import { api, render, setup } from '../../testing/application-store-views.testing';
import { installation } from '../../testing/application-store.testing';

import { AppInstallationRemoveModalComponent } from './app-installation-remove-modal.component';

describe('AppInstallationRemoveModalComponent', () => {
  beforeEach(() => setup());

  it('removes an application and keeps its data', () => {
    const { page } = render(AppInstallationRemoveModalComponent, { open: true, installation: installation() });
    const removed = jest.fn();

    page.removed.subscribe(removed);
    expect(page.text()).toContain('from the swarm');
    page.remove();
    expect(api['remove']).toHaveBeenCalledWith({ swarmId: 'swarm-1' }, 'inst-1', {}, false);
    expect([page.open(), removed.mock.calls.length]).toEqual([false, 1]);
  });

  it('deletes the data only with the typed name', () => {
    const row = installation({ swarm: null, subscriptionId: 'sub-1', itemId: 'item-1' });

    api['remove'].mockReturnValue(throwError(() => ({ error: { message: 'wrong name' } })));
    const { page } = render(AppInstallationRemoveModalComponent, { open: true, installation: row });

    expect(page.text()).toContain('from the server');
    expect(page.confirmLabel()).toBe('Type docs to confirm');
    page.deleteData.set(true);
    page.confirm = ' docs ';
    page.remove();
    expect(api['remove']).toHaveBeenCalledWith(
      { subscriptionId: 'sub-1', itemId: 'item-1' },
      'inst-1',
      { deleteData: true, confirm: 'docs' },
      false,
    );
    expect([page.error(), page.open()]).toEqual(['wrong name', true]);
  });
});
