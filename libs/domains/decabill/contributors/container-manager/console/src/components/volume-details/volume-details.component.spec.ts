import { configureTab, WORLD } from '../../testing/container-tab.testing';
import { byId, render } from '../../testing/swarm-views.testing';

import { VolumeDetailsComponent } from './volume-details.component';

describe('VolumeDetailsComponent', () => {
  it('shows its facts and its containers', () => {
    configureTab({}, true);

    const { el } = render(VolumeDetailsComponent, { volume: WORLD.volumes[1] });

    expect(byId(el, 'container-manager-volume')?.textContent).toContain('busy');
    expect(byId(el, 'container-manager-row-container')?.textContent).toContain('shop-web-1');
  });

  it('leads to its compose project', () => {
    const { call } = configureTab({}, true);

    render(VolumeDetailsComponent, { volume: WORLD.volumes[0] }).el.querySelector('a')?.click();
    expect(call('select')).toHaveBeenCalledWith({ type: 'compose', id: 'shop' });
  });
});
