import { of, throwError } from 'rxjs';

import { api, inDocument, render, setup } from '../../testing/application-store-views.testing';
import { installation, swarmOverview, withEntry } from '../../testing/application-store.testing';

import { AppStoreSwarmTabComponent } from './app-store-swarm-tab.component';

describe('AppStoreSwarmTabComponent', () => {
  beforeEach(() => setup());

  it('shows installations, open volumes and the entry server', () => {
    api['swarmOverview'].mockReturnValue(
      of(withEntry({ installations: [installation({ swarm: { ...installation().swarm!, openVolumes: 2 } })] })),
    );
    const { page, el, fixture } = render(AppStoreSwarmTabComponent, { recordId: 'swarm-1' });

    fixture.detectChanges();
    expect(api['swarmOverview']).toHaveBeenCalledWith('swarm-1', false);
    expect(el.querySelector('[data-testid="app-store-open-volumes"]')?.getAttribute('href')).toBe(
      '/addons/swarms/swarm-1?tab=volumes',
    );
    expect(el.querySelector('[data-testid="app-store-web-entry"]')).not.toBeNull();
    expect(page.canInstall()).toBe(true);
    fixture.destroy();
  });

  it('explains why nothing can be installed or changed', () => {
    api['swarmOverview'].mockReturnValue(of(swarmOverview({ blocker: 'store_missing' })));
    const { page, el, fixture } = render(AppStoreSwarmTabComponent, { recordId: 'swarm-1' });

    fixture.detectChanges();
    expect(page.canInstall()).toBe(false);
    expect(el.querySelector('[data-testid="app-store-swarm-blocked"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="app-store-swarm-install"]')).toBeNull();
    fixture.destroy();
  });

  it('warns about a problem of the entry server', () => {
    const overview = withEntry();

    overview.webEntry.servers[0] = { ...overview.webEntry.servers[0], state: 'problem', problem: 'left_swarm' };
    api['swarmOverview'].mockReturnValue(of(overview));
    const { page, fixture } = render(AppStoreSwarmTabComponent, { recordId: 'swarm-1' });

    expect(page.entryProblem()).toContain('web-1: not in the swarm any more');
    fixture.destroy();
  });

  it('says that the web addresses are down and offers another entry server', () => {
    const overview = withEntry();

    overview.webEntry.servers[0] = { ...overview.webEntry.servers[0], state: 'problem', problem: 'unreachable' };
    api['swarmOverview'].mockReturnValue(of(overview));
    const { page, el, fixture } = render(AppStoreSwarmTabComponent, { recordId: 'swarm-1' });

    fixture.detectChanges();
    expect(el.querySelector('[data-testid="app-store-entry-down"]')?.textContent).toContain('web-1');
    expect(el.querySelector('[data-testid="app-store-entry-problem"]')).toBeNull();
    el.querySelector<HTMLElement>('[data-testid="app-store-entry-down-choose"] button')?.click();
    fixture.detectChanges();
    expect(page.entryOpen()).toBe(true);
    expect(inDocument('app-web-entry-down')).not.toBeNull();
    expect(inDocument('app-web-entry-state')?.getAttribute('aria-label')).toBe('Unreachable');
    fixture.destroy();
  });

  it('looks again sooner while something runs, and keeps the list after an error', () => {
    jest.useFakeTimers();

    try {
      const running = installation({ status: 'installing' });

      api['swarmOverview'].mockReturnValueOnce(of(withEntry({ installations: [running] })));
      const { page, fixture } = render(AppStoreSwarmTabComponent, { recordId: 'swarm-1' });

      api['swarmOverview'].mockReturnValueOnce(throwError(() => ({ status: 500 })));
      jest.advanceTimersByTime(5000);
      expect(api['swarmOverview']).toHaveBeenCalledTimes(2);
      expect(page.error()).not.toBeNull();
      expect(page.overview()?.installations).toEqual([running]);
      jest.advanceTimersByTime(5000);
      expect(api['swarmOverview']).toHaveBeenCalledTimes(2);
      jest.advanceTimersByTime(10_000);
      expect(api['swarmOverview']).toHaveBeenCalledTimes(3);
      expect(page.error()).toBeNull();
      fixture.destroy();
      jest.advanceTimersByTime(60_000);
      expect(api['swarmOverview']).toHaveBeenCalledTimes(3);
    } finally {
      jest.useRealTimers();
    }
  });
});
