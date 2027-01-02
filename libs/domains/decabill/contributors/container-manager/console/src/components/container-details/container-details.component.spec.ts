import { configureTab, WORLD } from '../../testing/container-tab.testing';
import { byId, render } from '../../testing/swarm-views.testing';

import { ContainerDetailsComponent } from './container-details.component';

jest.mock('ng-apexcharts', () => jest.requireActual('../../testing/apexcharts.testing'));

describe('ContainerDetailsComponent', () => {
  const show = (index: number, state: Record<string, unknown> = {}) => {
    const fake = configureTab(state, true);

    return { ...fake, ...render(ContainerDetailsComponent, { container: WORLD.containers[index] }) };
  };
  const button = (el: HTMLElement, id: string) => byId(el, `container-manager-${id}`)?.querySelector('button');

  it('shows what it uses', () => {
    const { el } = show(0);

    expect(el.textContent).toContain('Resource usage');
    expect(byId(el, 'container-manager-row-network')?.textContent).toContain('shop_default');
    expect(byId(el, 'container-manager-row-volume')?.textContent).toContain('shop_data');
  });

  it('starts a stopped container, and has no usage of it', () => {
    const { el, call } = show(1);

    expect(el.textContent).not.toContain('Resource usage');
    button(el, 'start')?.click();
    expect(call('runContainerAction')).toHaveBeenCalledWith('ctr-2', 'start');
  });

  it('changes the range of the history', () => {
    const { el, call } = show(0);

    byId(el, 'metric-range-24h')?.querySelector('button')?.click();
    expect(call('setStatsHistoryRange')).toHaveBeenCalledWith('24h', false);
  });

  it('shows the newest logs', () => {
    const { el, set, fixture } = show(0, { loadingLogs$: true });

    expect(el.textContent).toContain('Loading logs...');
    set('loadingLogs$', false);
    set('logLines$', ['GET /']);
    set('logsTruncated$', true);
    fixture.detectChanges();
    expect(el.querySelector('[role="log"]')?.getAttribute('aria-label')).toBe('shop-web-1 logs');
    expect(el.textContent).toContain('older lines were truncated');
  });
});
