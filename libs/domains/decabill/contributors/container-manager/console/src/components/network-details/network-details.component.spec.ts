import { configureTab, WORLD } from '../../testing/container-tab.testing';
import { byId, render } from '../../testing/swarm-views.testing';

import { NetworkDetailsComponent } from './network-details.component';

describe('NetworkDetailsComponent', () => {
  it('shows its facts and its containers', () => {
    configureTab({}, true);

    const { el } = render(NetworkDetailsComponent, { network: WORLD.networks[2] });

    expect(byId(el, 'container-manager-network')?.textContent).toContain('web');
    expect(byId(el, 'container-manager-row-container')?.textContent).toContain('shop-web-1');
  });

  it('offers no removal for the networks of Docker itself', () => {
    configureTab({}, true);

    const remove = (index: number) =>
      byId(render(NetworkDetailsComponent, { network: WORLD.networks[index] }).el, 'container-manager-remove');

    expect([remove(0) !== null, remove(1)]).toEqual([true, null]);
  });
});
