import { throwError } from 'rxjs';

import { SWARM_ID, swarmDetail, swarmVolume } from '../../testing/container-swarms.testing';
import { api, byId, configure, render, useSwarmViews } from '../../testing/swarm-views.testing';

import { SwarmVolumeMoveModalComponent } from './swarm-volume-move-modal.component';

describe('SwarmVolumeMoveModalComponent', () => {
  useSwarmViews();

  it('shows what was restored before the move', () => {
    const restored = { id: 'vol-1', key: 'db', restoredAt: '2026-12-31T09:00:00.000Z', backupAt: null };

    api['moveVolume'].mockReturnValueOnce(
      throwError(() => ({
        error: { code: 'CONTAINER_SWARM_VOLUME_RESTORED', message: 'x', confirm: 'token', volumes: [restored] },
      })),
    );
    configure();
    const { page, fixture } = render(SwarmVolumeMoveModalComponent, {
      open: true,
      swarm: swarmDetail(),
      volume: swarmVolume(),
    });

    page.choose('item-2', 'restored');
    page.save();
    fixture.detectChanges();
    expect(page.error()).toBeNull();
    expect(page.restored()?.volumes).toEqual([restored]);
    expect(document.body.textContent).toContain('date of the backup is not known');
    // Another choice is not covered by the answer.
    const { confirm } = page.restored() ?? { confirm: '' };

    page.choose('item-2', 'empty');
    fixture.detectChanges();
    expect(page.restored()).toBeNull();
    expect(byId(document.body, 'container-swarm-volume-move-empty')?.textContent).toContain('without its data');
    page.choose('item-2', 'restored');
    page.restored.set({ volumes: [restored], confirm });
    page.save();
    expect(api['moveVolume'].mock.calls[1][2]).toEqual({ itemId: 'item-2', data: 'restored', confirm: 'token' });
    expect(page.open()).toBe(false);
  });

  it('moves only with the confirmations the API asks for', () => {
    api['moveVolume'].mockReturnValueOnce(
      throwError(() => ({ error: { code: 'CONTAINER_SWARM_VOLUME_SERVER_OFF', message: 'x' } })),
    );
    api['moveVolume'].mockReturnValueOnce(
      throwError(() => ({ error: { code: 'CONTAINER_SWARM_VOLUME_OLDER', message: 'x' } })),
    );
    configure();
    const { page } = render(SwarmVolumeMoveModalComponent, {
      open: true,
      swarm: swarmDetail(),
      volume: swarmVolume(),
    });

    expect(page.servers().map(({ name }) => name)).toEqual(['web-2']);
    expect(page.asksServerOff()).toBe(false);
    page.itemId.set('item-2');
    expect(page.valid()).toBe(false);
    page.data.set('restored');
    page.save();
    expect(page.asksServerOff()).toBe(true);
    expect(page.error()).toContain('Switch it off');
    page.serverOff.set(true);
    page.save();
    expect(page.asksOlder()).toBe(true);
    expect(page.valid()).toBe(false);
    page.acceptOlder.set(true);
    page.save();
    expect(api['moveVolume']).toHaveBeenLastCalledWith(
      SWARM_ID,
      'vol-1',
      { itemId: 'item-2', data: 'restored', serverOff: true, acceptOlder: true },
      false,
    );
    expect(page.open()).toBe(false);
  });
});
