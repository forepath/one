import { throwError } from 'rxjs';

import { api, notify, render, settle, setup } from '../../testing/application-store-views.testing';
import { installation, QUESTION, withEntry } from '../../testing/application-store.testing';

import { AppInstallationsTableComponent } from './app-installations-table.component';

describe('AppInstallationsTableComponent', () => {
  beforeEach(() => setup());

  const table = (row = installation(), inputs: Record<string, unknown> = {}) =>
    render(AppInstallationsTableComponent, {
      place: { swarmId: 'swarm-1' },
      overview: withEntry({ installations: [row] }),
      persistKey: 'x',
      testId: 'x',
      ...inputs,
    });

  it('updates after the questions about new volumes', async () => {
    const row = installation({ updateAvailable: '2.0.0' });

    api['update'].mockReturnValueOnce(throwError(() => QUESTION));
    const { page } = render(AppInstallationsTableComponent, {
      place: { swarmId: 'swarm-1' },
      overview: withEntry({ installations: [row] }),
      persistKey: 'x',
      testId: 'x',
    });

    page.onRowAction(row, 'update');
    page.confirmUpdate();
    await settle();
    expect(page.questions.current()).not.toBeNull();
    expect(notify.error).not.toHaveBeenCalled();
    page.volumesQuestion()?.confirm([{ key: 'db', startEmpty: true }]);
    expect(api['update']).toHaveBeenLastCalledWith(
      { swarmId: 'swarm-1' },
      'inst-1',
      { version: '2.0.0', volumes: [{ key: 'db', startEmpty: true }] },
      false,
    );
    expect(page.questions.current()).toBeNull();
  });

  it('offers what the state of a row allows', () => {
    const { page } = table();
    const ids = (row: Parameters<typeof page.rowMenu>[0]) =>
      page
        .rowMenu(row)
        .filter(({ disabled }) => !disabled)
        .map(({ id }) => id);

    expect(ids(installation({ updateAvailable: '2.0.0' }))).toEqual([
      'details',
      'settings',
      'update',
      'redeploy',
      'remove',
    ]);
    expect(ids(installation({ status: 'installing', role: 'ingress' }))).toEqual(['details']);
    expect(
      page.rowMenu(installation({ status: 'failed', lastDeployedAt: null })).find(({ id }) => id === 'redeploy')?.label,
    ).toBe('Retry');
  });

  it('only removes applications while the swarm is blocked', () => {
    const { page } = table(installation(), { blocked: true });
    const open = page.rowMenu(installation()).filter(({ disabled }) => !disabled);

    expect(open.map(({ id }) => id)).toEqual(['details', 'remove']);
  });

  it('opens the dialog of each action', () => {
    const { page } = table();
    const opened = {
      details: page.detailsOpen,
      settings: page.settingsOpen,
      update: page.updateOpen,
      redeploy: page.redeployOpen,
      remove: page.removeOpen,
    };

    for (const [action, open] of Object.entries(opened)) {
      page.onRowAction(installation(), action);
      expect(open()).toBe(true);
    }
  });

  it('redeploys after a confirmation, and says why it failed', () => {
    const { page } = table();
    const refreshed = jest.fn();

    page.refresh.subscribe(refreshed);
    page.onRowAction(installation(), 'redeploy');
    page.confirmRedeploy();
    expect(api['redeploy']).toHaveBeenCalledWith({ swarmId: 'swarm-1' }, 'inst-1', false);
    expect([notify.success.mock.calls.length, refreshed.mock.calls.length]).toEqual([1, 1]);
    api['redeploy'].mockReturnValue(throwError(() => ({ error: { message: 'busy' } })));
    page.confirmRedeploy();
    expect(notify.error).toHaveBeenCalledWith('busy');
  });
});
