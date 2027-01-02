import { of } from 'rxjs';

import { SWARM_ID, SWARM_SERVICE, swarmDetail } from '../../testing/container-swarms.testing';
import { api, byId, configure, render, useSwarmViews } from '../../testing/swarm-views.testing';

import { SwarmServicesTabComponent } from './swarm-services-tab.component';

describe('SwarmServicesTabComponent', () => {
  useSwarmViews();

  it('another add-on scales and restarts its own', () => {
    configure();
    const { page } = render(SwarmServicesTabComponent, { swarm: swarmDetail() });
    const menu = page.rowMenu({ ...SWARM_SERVICE, owner: { module: 'application-store', label: 'Store' } });

    expect(menu.map(({ id }) => id)).toEqual(['tasks', 'logs']);
  });

  it('names those whose local data nobody protects', () => {
    api['services'].mockReturnValue(of({ services: [{ ...SWARM_SERVICE, unprotected: true }], collectedAt: '' }));
    configure();
    const { fixture, el } = render(SwarmServicesTabComponent, { swarm: swarmDetail() });

    fixture.detectChanges();
    expect(byId(el, 'container-swarm-unprotected')?.textContent).toContain('shop_web');
  });

  it('lists, scales, restarts and shows logs', () => {
    configure();
    const { page, el, fixture } = render(SwarmServicesTabComponent, { swarm: swarmDetail() });

    expect(el.textContent).toContain('shop_web');
    page.onRowAction(SWARM_SERVICE, 'tasks');
    fixture.detectChanges();
    expect(byId(el, 'container-swarm-task')?.textContent).toContain('web-1');

    page.onRowAction(SWARM_SERVICE, 'scale');
    page.replicas.set('-1');
    expect(page.replicasValid()).toBe(false);
    page.replicas.set('5');
    page.scale();
    expect(api['scale']).toHaveBeenCalledWith(SWARM_ID, 'svc-1', 5, false);

    page.onRowAction(SWARM_SERVICE, 'restart');
    page.restart();
    expect(api['restart']).toHaveBeenCalledWith(SWARM_ID, 'svc-1', false);

    page.onRowAction(SWARM_SERVICE, 'logs');
    expect(page.logText()).toBe('listening');
  });

  it('asks nothing before the swarm runs', () => {
    configure();
    render(SwarmServicesTabComponent, { swarm: swarmDetail({ state: 'planned', startedAt: null }) });

    expect(api['services']).not.toHaveBeenCalled();
  });
});
