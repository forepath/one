import { stackVolume } from '../../testing/container-swarms.testing';
import { byId, configure, render, useSwarmViews } from '../../testing/swarm-views.testing';

import { SwarmStackVolumesModalComponent } from './swarm-stack-volumes-modal.component';

describe('SwarmStackVolumesModalComponent', () => {
  useSwarmViews();

  it('server, kept data and data per server', () => {
    const kept = [{ volumeId: 'vol-9', stack: 'shop', key: 'data', serverName: 'web-2', usable: true }];

    configure();
    const { page } = render(SwarmStackVolumesModalComponent, {
      open: true,
      volumes: [
        stackVolume(),
        stackVolume({ key: 'files', question: 'renamed', kept }),
        stackVolume({ key: 'logs', question: 'per_server', perServer: true, itemId: null, servers: [] }),
        stackVolume({ key: 'known', isNew: false, fixed: true, servers: [] }),
      ],
      servers: [
        { itemId: 'item-1', name: 'web-1' },
        { itemId: 'item-2', name: 'web-2' },
      ],
      saveLabel: 'Save',
    });
    const confirmed = jest.fn();

    page.confirmed.subscribe(confirmed);
    expect(page.rows().map(({ volume }) => volume.key)).toEqual(['db', 'files', 'logs']);
    expect(page.rows()[0].servers.map(({ name }) => name)).toEqual(['web-1', 'web-2']);
    expect(page.valid()).toBe(false);
    page.rows()[0].itemId = 'item-2';
    page.rows()[1].data = 'vol-9';
    page.rows()[2].perServer = true;
    page.revision.set(1);
    expect(page.valid()).toBe(true);
    page.save();
    expect(confirmed).toHaveBeenCalledWith([
      { key: 'db', itemId: 'item-2' },
      { key: 'files', volumeId: 'vol-9' },
      { key: 'logs', perServer: true },
    ]);
    page.rows()[1].data = page.startEmpty;
    page.save();
    expect(confirmed.mock.calls[1][0][1]).toEqual({ key: 'files', startEmpty: true, itemId: 'item-1' });
  });

  it('names kept data the volume cannot continue with, and still asks', () => {
    const kept = [{ volumeId: 'vol-9', stack: 'shop', key: 'data', serverName: 'web-2', usable: false }];

    configure();
    const { page, fixture } = render(SwarmStackVolumesModalComponent, {
      open: true,
      volumes: [stackVolume({ question: 'renamed', kept })],
      servers: [
        { itemId: 'item-1', name: 'web-1' },
        { itemId: 'item-2', name: 'web-2' },
      ],
      saveLabel: 'Save',
    });

    fixture.detectChanges();
    expect(byId(document.body, 'container-swarm-stack-volume-unusable')?.textContent).toContain('shop_data (web-2)');
    expect(document.body.querySelector('option[value="vol-9"]')).toBeNull();
    expect(page.valid()).toBe(false);
    page.rows()[0].data = page.startEmpty;
    page.revision.set(1);
    expect(page.valid()).toBe(true);
  });
});
