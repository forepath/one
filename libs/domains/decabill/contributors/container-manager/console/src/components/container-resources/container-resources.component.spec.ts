import { configureTab, GIB, WORLD } from '../../testing/container-tab.testing';
import { byId, render } from '../../testing/swarm-views.testing';

import { ContainerResourcesComponent } from './container-resources.component';

describe('ContainerResourcesComponent', () => {
  it('shows everything and searches it', () => {
    configureTab({}, true);

    const { el, fixture } = render(ContainerResourcesComponent);
    const search = el.querySelector('input') as HTMLInputElement;

    expect(byId(el, 'container-manager-group-compose')).not.toBeNull();
    expect(byId(el, 'container-manager-row-swarm')).not.toBeNull();
    search.value = 'busy';
    search.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(el.querySelectorAll('fpc-list-item')).toHaveLength(1);
  });

  it('opens a new project, refreshes and installs Docker', () => {
    const { call, set } = configureTab({}, true);
    const { el, fixture } = render(ContainerResourcesComponent);
    const click = (id: string) => byId(el, `container-manager-${id}`)?.querySelector('button')?.click();

    click('new-compose');
    expect(call('openComposeEditor')).toHaveBeenCalledWith(null);
    click('refresh');
    expect(call('reload')).toHaveBeenCalled();
    set('dockerMissing$', { installing: false });
    fixture.detectChanges();
    click('install-docker');
    expect(call('installDocker')).toHaveBeenCalled();
  });

  it('adds up the limits of the containers', () => {
    const host = { memoryBytes: 4 * GIB, limitedMemoryBytes: 5 * GIB, unlimitedCount: 1 };

    configureTab({ resources$: { ...WORLD, host } }, true);
    expect(byId(render(ContainerResourcesComponent).el, 'container-manager-host')?.textContent?.trim()).toBe(
      'Memory limits: 5.0 GB of 4.0 GB, without a limit: 1',
    );
  });
});
