import { SWARM_ID, swarmDetail } from '../../testing/container-swarms.testing';
import { api, configure, render, useSwarmViews } from '../../testing/swarm-views.testing';

import { SwarmNodesModalComponent } from './swarm-nodes-modal.component';

describe('SwarmNodesModalComponent', () => {
  useSwarmViews();

  it('adds servers with their role', () => {
    configure();
    const { page } = render(SwarmNodesModalComponent, { open: true, swarm: swarmDetail() });

    page.selected.set(['item-1']);
    page.save();
    expect(api['addNodes']).toHaveBeenCalledWith(
      SWARM_ID,
      [{ subscriptionId: 'sub-1', itemId: 'item-1', role: 'worker' }],
      false,
    );
    expect(page.open()).toBe(false);
  });
});
