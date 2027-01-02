import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';

import { SERVICE_SWARM } from '../../testing/container-swarms.testing';
import { configureTab, swarms } from '../../testing/container-tab.testing';

import { ContainerManagerTabStore } from './container-manager-tab.store';

describe('ContainerManagerTabStore', () => {
  it('finds what is open', () => {
    const { set } = configureTab({}, true);
    const store = TestBed.inject(ContainerManagerTabStore);

    expect(store.detailsOpen()).toBe(false);
    set('selected$', { type: 'container', id: 'ctr-1' });
    expect([store.container()?.name, store.image(), store.detailsOpen()]).toEqual(['shop-web-1', undefined, true]);
    set('selected$', { type: 'network', id: 'gone' });
    expect(store.detailsOpen()).toBe(false);
    set('composeEditor$', { name: null, loading: false, files: null });
    expect(store.detailsOpen()).toBe(true);
  });

  it('opens either a resource or the swarm', () => {
    const { call } = configureTab({}, true);
    const store = TestBed.inject(ContainerManagerTabStore);

    store.sidebarOpen.set(true);
    store.openSwarm();
    expect([store.swarmOpen(), store.sidebarOpen(), store.detailsOpen()]).toEqual([true, false, true]);
    expect(call('select')).toHaveBeenLastCalledWith(null);
    store.open({ type: 'image', id: 'sha256:img' });
    expect(store.swarmOpen()).toBe(false);
    store.openSwarm();
    store.openComposeEditor(null);
    expect(store.swarmOpen()).toBe(false);
  });

  it('keeps the swarm when it cannot be asked', () => {
    configureTab({}, true);

    const store = TestBed.inject(ContainerManagerTabStore);

    swarms.ofService.mockReturnValue(throwError(() => new Error('down')));
    store.refresh();
    expect(store.serviceSwarm()).toBe(SERVICE_SWARM);
    swarms.ofService.mockReturnValue(of({ ...SERVICE_SWARM, available: false }));
    store.loadSwarm();
    expect(store.serviceSwarm()?.available).toBe(false);
  });

  it('knows pending actions and related rows', () => {
    configureTab({ pendingAction$: 'image:1' }, true);

    const store = TestBed.inject(ContainerManagerTabStore);

    expect([store.isPending('image', '1'), store.isPending('image', '2')]).toEqual([true, false]);
    expect(store.rowsOf('volume', ['busy']).map(({ title }) => title)).toEqual(['busy']);
  });
});
