import { of, throwError } from 'rxjs';

import { SWARM_ID, swarmDetail, swarmVolume } from '../../testing/container-swarms.testing';
import { api, byId, configure, notify, render, useSwarmViews } from '../../testing/swarm-views.testing';

import { SwarmVolumesTabComponent } from './swarm-volumes-tab.component';

describe('SwarmVolumesTabComponent', () => {
  useSwarmViews();

  it('offers what the state allows', () => {
    configure();
    const { page, el, fixture } = render(SwarmVolumesTabComponent, { swarm: swarmDetail() });
    const question = { state: 'outdated' as const, reason: 'older_data' as const, itemIds: ['item-1'] };
    const menu = (overrides: Parameters<typeof swarmVolume>[0]) =>
      page.rowMenu(swarmVolume(overrides)).map(({ id }) => id);

    expect(menu({})).toEqual(['details', 'move']);
    expect(menu({ state: 'missing', question })).toEqual(['details', 'decide', 'move']);
    expect(menu({ state: 'outdated', question })).toEqual(['details', 'accept', 'move']);
    expect(menu({ state: 'question', placedAt: null, question })).toEqual(['details', 'decide']);
    expect(menu({ state: 'failed', placedAt: null })).toEqual(['details']);
    expect(menu({ perServer: true })).toEqual(['details']);
    expect(menu({ state: 'moving' })).toEqual(['details', 'move', 'cancel-move']);
    // Locked on the old server already.
    expect(menu({ state: 'moving', copies: [{ ...swarmVolume().copies[0], state: 'retired' }] })).toEqual([
      'details',
      'move',
    ]);
    // Waits for a server that may be gone.
    expect(menu({ state: 'copying', placedAt: null })).toEqual(['details', 'move']);
    expect(menu({ state: 'waiting', reason: 'deleting', services: [] })).toEqual(['details']);

    // Never started, and its stack is gone: it can always be deleted, and nothing else helps.
    for (const state of ['copying', 'moving', 'question', 'failed'] as const) {
      expect(menu({ state, placedAt: null, services: [], copies: [] })).toEqual(['details', 'delete']);
    }

    expect(menu({ state: 'moving', services: [] })).toEqual(['details', 'move', 'cancel-move']);

    page.onRowAction(swarmVolume({ state: 'moving' }), 'cancel-move');
    expect(api['moveVolume']).toHaveBeenCalledWith(SWARM_ID, 'vol-1', { itemId: 'item-1', data: 'current' }, false);

    page.onRowAction(page.volumes()[0], 'details');
    fixture.detectChanges();
    expect(byId(el, 'container-swarm-volume-copy')?.textContent).toContain('web-1: in use');
    page.onRowAction(swarmVolume({ state: 'outdated', question }), 'accept');
    expect(api['decideVolume']).not.toHaveBeenCalled();
    page.accept();
    expect(api['decideVolume']).toHaveBeenCalledWith(SWARM_ID, 'vol-1', { action: 'accept', question }, false);
  });

  it('shows when a copy was restored and how old the backup is', () => {
    const [copy] = swarmVolume().copies;

    api['volumes'].mockReturnValue(
      of([
        swarmVolume({
          copies: [{ ...copy, restoredAt: '2026-12-31T09:00:00.000Z', backupAt: '2026-12-30T01:00:00.000Z' }],
        }),
      ]),
    );
    configure();
    const { page, el, fixture } = render(SwarmVolumesTabComponent, { swarm: swarmDetail() });

    page.toggle(page.volumes()[0]);
    fixture.detectChanges();
    expect(byId(el, 'container-swarm-volume-restored')?.textContent).toMatch(/\(restored .+, backup of .+\)/);
  });

  describe('deleting data', () => {
    const deletion = (over: object = {}) => ({
      id: 'vol-1',
      key: 'data',
      kind: 'named',
      path: null,
      entry: true,
      copies: [{ itemId: 'item-1', serverName: 'web-1', lastUsedAt: '2026-12-30T01:00:00.000Z', serverGone: false }],
      skipped: [],
      directory: '/x/vol-1',
      ...over,
    });
    const refuse = (body: object) => throwError(() => ({ status: 409, error: body }));
    const asks = (confirm: string, over: object = {}) =>
      refuse({ code: 'CONTAINER_SWARM_VOLUME_DELETE', confirm, volumes: [deletion(over)] });

    it('is offered for unused volumes and old copies only', () => {
      configure();
      const { page } = render(SwarmVolumesTabComponent, { swarm: swarmDetail() });
      const [copy] = swarmVolume().copies;
      const offered = (over: Parameters<typeof swarmVolume>[0]) =>
        page.rowMenu(swarmVolume(over)).some(({ id, danger }) => id === 'delete' && danger);

      expect(offered({})).toBe(false);
      expect(offered({ services: [] })).toBe(true);
      expect(offered({ services: [], state: 'moving' })).toBe(false);
      expect(offered({ copies: [copy, { ...copy, state: 'retired' }] })).toBe(true);
    });

    it('shows what goes, and again when it changed, before it deletes', () => {
      api['deleteVolume'].mockReturnValueOnce(asks('one')).mockReturnValueOnce(asks('two', { entry: false }));
      configure();
      const { page, fixture } = render(SwarmVolumesTabComponent, { swarm: swarmDetail() });

      page.onRowAction(page.volumes()[0], 'delete');
      fixture.detectChanges();
      expect(api['deleteVolume']).toHaveBeenLastCalledWith(SWARM_ID, 'vol-1', false, undefined);
      expect(page.deletionText()).toMatch(/^The data of data is deleted for good\. This cannot be undone\./);
      expect(page.deletionText()).toContain('A container that mounts a folder above it does not prevent this');
      expect(byId(document.body, 'container-swarm-volume-delete-copy')?.textContent).toMatch(/web-1 \(last used .+\)/);

      page.confirmDeletion();
      expect(api['deleteVolume']).toHaveBeenLastCalledWith(SWARM_ID, 'vol-1', false, 'one');
      expect(page.deletionText()).toMatch(/^Something has changed in the meantime.+Only the old data/);
      expect(notify.error).not.toHaveBeenCalled();
      expect(notify.success).not.toHaveBeenCalled();

      page.confirmDeletion();
      expect(api['deleteVolume']).toHaveBeenLastCalledWith(SWARM_ID, 'vol-1', false, 'two');
      expect(page.deletion()).toBeNull();
      expect(page.volumes()).toEqual([]);
      expect(notify.success).toHaveBeenCalledTimes(1);
    });

    it('says that the data went with a deleted server', () => {
      const copy = { itemId: 'item-1', serverName: null, lastUsedAt: null, serverGone: true };

      api['deleteVolume'].mockReturnValueOnce(asks('one', { copies: [copy] }));
      configure();
      const { page, fixture } = render(SwarmVolumesTabComponent, { swarm: swarmDetail() });

      page.erase('vol-1');
      fixture.detectChanges();
      expect(page.deletionText()).toBe(
        'The server was deleted, and the data with it. Only the entry in Decabill goes.',
      );
      expect(byId(document.body, 'container-swarm-volume-delete-copy')?.textContent).toContain('was deleted');
    });

    it.each([
      ['unclear', null, 'Docker could not say what uses it, so nothing was deleted. Try again (web-1).'],
      ['set_aside', '/x/.deleted-1.2', 'is in another folder now (/x/.deleted-1.2, web-1).'],
      ['last_copy', null, 'so this may be the only copy left (web-1).'],
    ])('says why nothing was deleted: %s', (reason, usedBy, text) => {
      api['deleteVolume'].mockReturnValueOnce(
        refuse({ code: 'CONTAINER_SWARM_VOLUME_NOT_DELETED', reason, usedBy, serverName: 'web-1' }),
      );
      configure();
      const { page } = render(SwarmVolumesTabComponent, { swarm: swarmDetail() });

      page.erase('vol-1', 'one');
      expect(JSON.stringify(notify.error.mock.calls)).toContain(text);
    });

    it('names the servers that could not be asked, instead of saying that there is no data', () => {
      const skipped = [{ itemId: 'item-2', serverName: 'web-2' }];

      api['deleteVolume']
        .mockReturnValueOnce(asks('one', { copies: [], skipped }))
        .mockReturnValueOnce(asks('two', { copies: [] }));
      configure();
      const { page } = render(SwarmVolumesTabComponent, { swarm: swarmDetail() });

      page.erase('vol-1');
      expect(page.deletionText()).toBe(
        'Only the entry in Decabill goes. These servers do not answer or are suspended, and an unfinished copy may stay there in the folder /x/vol-1: web-2.',
      );
      page.erase('vol-1');
      expect(page.deletionText()).toContain('Decabill keeps no data');
    });

    it('says when large data goes on being deleted in the background', () => {
      const [copy] = swarmVolume().copies;

      api['deleteVolume'].mockReturnValueOnce(
        of([swarmVolume({ state: 'waiting', reason: 'deleting', copies: [{ ...copy, state: 'deleting' }] })]),
      );
      configure();
      const { page } = render(SwarmVolumesTabComponent, { swarm: swarmDetail() });

      page.erase('vol-1', 'one');
      expect(notify.success).toHaveBeenCalledWith('The data is large and is being deleted in the background.');
    });

    it('says that folders of the customer stay, and why nothing was deleted', () => {
      api['deleteVolume']
        .mockReturnValueOnce(asks('one', { kind: 'bind', path: '/srv/db' }))
        .mockReturnValueOnce(
          refuse({ code: 'CONTAINER_SWARM_VOLUME_NOT_DELETED', reason: 'unreachable', serverName: 'web-1' }),
        );
      configure();
      const { page } = render(SwarmVolumesTabComponent, { swarm: swarmDetail() });

      page.erase('vol-1');
      expect(page.deletionText()).toBe(
        'Only the entry in Decabill goes. Your folder /srv/db and everything in it stays.',
      );
      page.confirmDeletion();
      expect(page.volumes()).toHaveLength(1);
      expect(JSON.stringify(notify.error.mock.calls)).toContain(
        'Nothing was reported as deleted. The server or its Docker does not answer (web-1).',
      );
    });
  });
});
