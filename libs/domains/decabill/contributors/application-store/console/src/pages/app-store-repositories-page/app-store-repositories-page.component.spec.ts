import { of, throwError } from 'rxjs';

import { api, notify, render, setup } from '../../testing/application-store-views.testing';
import { repository } from '../../testing/application-store.testing';

import { AppStoreRepositoriesPageComponent } from './app-store-repositories-page.component';

describe('AppStoreRepositoriesPageComponent', () => {
  beforeEach(() => setup());

  it('lists repositories; the default one cannot be removed', () => {
    const { page } = render(AppStoreRepositoriesPageComponent);
    const ids = (row: Parameters<typeof page.rowMenu>[0]) => page.rowMenu(row).map(({ id }) => id);

    expect(page.rows()).toHaveLength(1);
    expect(ids(repository())).toEqual(['sync', 'edit', 'delete']);
    expect(ids(repository({ isDefault: true }))).toEqual(['sync', 'edit']);
    expect(page.rowMenu(repository({ enabled: false }))[0].disabled).toBe(true);
  });

  it('names every state', () => {
    const { page } = render(AppStoreRepositoriesPageComponent);
    const states = ['ok', 'pending', 'error', 'untrusted', 'disabled'] as const;

    expect(states.map((status) => page.statusLabel(repository({ status })))).toEqual([
      'Verified',
      'Not fetched yet',
      'Fetch failed',
      'No signing key',
      'Disabled',
    ]);
  });

  it('fetches a repository now and says how it went', () => {
    const { page } = render(AppStoreRepositoriesPageComponent);

    page.onRowAction(repository(), 'sync');
    expect(notify.success).toHaveBeenCalledWith(page.t.synced);
    api['syncRepository'].mockReturnValue(of({ status: 'untrusted', error: null }));
    page.onRowAction(repository(), 'sync');
    expect(notify.error).toHaveBeenLastCalledWith('No signing key');
    api['syncRepository'].mockReturnValue(throwError(() => ({ error: { message: 'offline' } })));
    page.onRowAction(repository(), 'sync');
    expect(notify.error).toHaveBeenLastCalledWith('offline');
  });

  it('opens the dialog for a new and for an existing repository', () => {
    const { page } = render(AppStoreRepositoriesPageComponent);
    const row = repository();

    page.onRowAction(row, 'edit');
    expect([page.modalOpen(), page.editing()]).toEqual([true, row]);
    page.openCreate();
    expect([page.modalOpen(), page.editing()]).toEqual([true, null]);
  });

  it('removes a repository after a confirmation', () => {
    const { page } = render(AppStoreRepositoriesPageComponent);

    page.onRowAction(repository(), 'delete');
    expect(page.confirmOpen()).toBe(true);
    page.confirmDelete();
    expect(api['deleteRepository']).toHaveBeenCalledWith('repo-2');
    expect(api['repositories']).toHaveBeenCalledTimes(2);
  });
});
