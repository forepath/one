import { configureTab, WORLD } from '../../testing/container-tab.testing';
import { byId, render } from '../../testing/swarm-views.testing';

import { ImageDetailsComponent } from './image-details.component';

describe('ImageDetailsComponent', () => {
  it('shows its facts and its containers', () => {
    configureTab({}, true);

    const { el } = render(ImageDetailsComponent, { image: WORLD.images[0] });

    expect(byId(el, 'container-manager-image')?.textContent).toContain('nginx:latest');
    expect(byId(el, 'container-manager-row-container')?.textContent).toContain('shop-web-1');
  });

  it('can be removed unless a container uses it', () => {
    configureTab({}, true);

    const remove = (index: number) =>
      byId(render(ImageDetailsComponent, { image: WORLD.images[index] }).el, 'container-manager-remove')?.querySelector(
        'button',
      )?.disabled;

    expect([remove(0), remove(1)]).toEqual([true, false]);
  });
});
