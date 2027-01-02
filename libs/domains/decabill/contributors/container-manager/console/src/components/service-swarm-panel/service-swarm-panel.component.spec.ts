import { SERVICE_SWARM, SWARM_ID, swarmDetail } from '../../testing/container-swarms.testing';
import { api, byId, configure, render, useSwarmViews } from '../../testing/swarm-views.testing';

import { ServiceSwarmPanelComponent } from './service-swarm-panel.component';

describe('ServiceSwarmPanelComponent', () => {
  useSwarmViews();

  const inputs = { subscriptionId: 'sub-1', itemId: 'item-1' };

  it('offers to create and to join a swarm', () => {
    configure();
    const joinable = [{ id: 's2', name: 'other', networkId: 'net-1', networkName: 'backbone', state: 'active' }];
    const { page, el } = render(ServiceSwarmPanelComponent, {
      ...inputs,
      overview: { ...SERVICE_SWARM, joinable },
    });

    expect(byId(el, 'container-manager-swarm-create')).not.toBeNull();
    page.openJoin();
    page.joinRole.set('manager');
    page.join();
    expect(api['addNodes']).toHaveBeenCalledWith('s2', [{ ...inputs, role: 'manager' }], false);
    expect(page.joinOpen()).toBe(false);
  });

  it('leaves a swarm of somebody else alone', () => {
    configure();
    const { el } = render(ServiceSwarmPanelComponent, { ...inputs, overview: SERVICE_SWARM, foreign: true });

    expect(byId(el, 'container-manager-swarm-foreign')).not.toBeNull();
    expect(byId(el, 'container-manager-swarm-create')).toBeNull();
  });

  it('shows the part of the server and its actions', () => {
    configure();
    const swarm = swarmDetail();
    const { page, el } = render(ServiceSwarmPanelComponent, {
      ...inputs,
      overview: { swarm, node: swarm.nodes[1], available: true, joinable: [] },
    });

    expect(byId(el, 'container-manager-swarm-link')?.getAttribute('href')).toBe(`/addons/swarms/${SWARM_ID}`);
    page.act('drain');
    expect(api['nodeAction']).not.toHaveBeenCalled();
    page.confirm();
    expect(api['nodeAction']).toHaveBeenCalledWith(SWARM_ID, 'node-2', 'drain', false, undefined);
  });
});
