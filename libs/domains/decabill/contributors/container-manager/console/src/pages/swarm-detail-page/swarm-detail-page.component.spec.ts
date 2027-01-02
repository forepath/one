import { of, throwError } from 'rxjs';

import { SWARM_ID, swarmDetail, swarmNode } from '../../testing/container-swarms.testing';
import { api, byId, configure, navigate, render, useSwarmViews } from '../../testing/swarm-views.testing';

import { SwarmDetailPageComponent } from './swarm-detail-page.component';

describe('SwarmDetailPageComponent', () => {
  useSwarmViews();

  it('shows state, warnings and the servers', () => {
    api['get'].mockReturnValue(of(swarmDetail({ warnings: ['single_manager'] })));
    configure();
    const { el, page } = render(SwarmDetailPageComponent);

    expect(el.textContent).toContain('production');
    expect(byId(el, 'container-swarm-warning')).not.toBeNull();
    expect(byId(el, 'container-swarm-nodes')).not.toBeNull();
    expect(byId(el, 'container-swarm-planned')).toBeNull();
    expect(page.retryable()).toBe(false);
  });

  it('switches between the tabs', () => {
    configure();
    const { el, page, fixture } = render(SwarmDetailPageComponent);

    for (const [tab, id] of [
      ['stacks', 'container-swarm-stacks'],
      ['services', 'container-swarm-services'],
      ['volumes', 'container-swarm-volumes'],
      ['history', 'container-swarm-history'],
    ]) {
      page.openTab(tab);
      fixture.detectChanges();
      expect(byId(el, id)).not.toBeNull();
    }

    page.openTab('unknown');
    expect(page.activeTab()).toBe('history');
  });

  it('shows tabs of other add-ons and opens the tab of the address', () => {
    configure(false, 'extra');
    const { el, page } = render(SwarmDetailPageComponent);

    expect(page.tabs.map(({ id }) => id).slice(0, 3)).toEqual(['nodes', 'extra', 'stacks']);
    expect(page.activeTab()).toBe('extra');
    expect(byId(el, 'extra')?.textContent).toBe(SWARM_ID);
    page.openTab('volumes');
    expect(navigate).toHaveBeenCalledWith([], expect.objectContaining({ queryParams: { tab: 'volumes' } }));
  });

  it('dissolves a running swarm in the background and a planned one at once', () => {
    configure();
    const { page } = render(SwarmDetailPageComponent);

    page.askDissolve();
    page.force.set(true);
    page.dissolve();
    expect(api['dissolve']).toHaveBeenCalledWith(SWARM_ID, true, false, undefined);
    expect(navigate).not.toHaveBeenCalled();

    page.swarm.set(swarmDetail({ state: 'planned' }));
    page.askDissolve();
    expect(page.force()).toBe(false);
    page.dissolve();
    expect(navigate).toHaveBeenCalledWith(['/addons', 'swarms']);
  });

  it('returns to the list once a dissolved swarm is gone', () => {
    configure();
    const { page } = render(SwarmDetailPageComponent);

    page.swarm.set(swarmDetail({ state: 'dissolving' }));
    api['get'].mockReturnValue(throwError(() => ({ status: 404 })));
    page.load();
    expect(navigate).toHaveBeenCalledWith(['/addons', 'swarms']);
    expect(page.editable()).toBe(false);
  });

  it('says what is wrong with an unreachable swarm and leads to the recovery', () => {
    api['get'].mockReturnValue(of(swarmDetail({ state: 'unreachable', warnings: ['majority_lost'] })));
    configure();
    const { el, page, fixture } = render(SwarmDetailPageComponent);

    expect(byId(el, 'container-swarm-warning')?.textContent).toContain('lost their majority');
    expect(el.textContent).not.toContain('only one manager');
    (byId(el, 'container-swarm-recover')?.querySelector('button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(page.recoveryOpen()).toBe(true);
    expect(api['recovery']).toHaveBeenCalledWith(SWARM_ID, false);
  });

  it('offers no recovery while the swarm works', () => {
    api['get'].mockReturnValue(of(swarmDetail({ warnings: ['majority_at_risk'] })));
    configure();

    expect(byId(render(SwarmDetailPageComponent).el, 'container-swarm-recover')).toBeNull();
    expect(api['recovery']).not.toHaveBeenCalled();
  });

  it('locks changes while the swarm is being recovered', () => {
    api['get'].mockReturnValue(of(swarmDetail({ state: 'recovering' })));
    configure();
    const { el, page } = render(SwarmDetailPageComponent);

    expect(page.editable()).toBe(false);
    expect(byId(el, 'container-swarm-edit')).toBeNull();
    expect(byId(el, 'container-swarm-dissolve')).not.toBeNull();
    expect(byId(el, 'container-swarm-recovering')).not.toBeNull();
  });

  it('tries again after a failure', () => {
    api['get'].mockReturnValue(of(swarmDetail({ nodes: [swarmNode({ state: 'failed' })] })));
    configure();
    const { page } = render(SwarmDetailPageComponent);

    expect(page.retryable()).toBe(true);
    page.retry();
    expect(api['retry']).toHaveBeenCalledWith(SWARM_ID, false);
  });
});
