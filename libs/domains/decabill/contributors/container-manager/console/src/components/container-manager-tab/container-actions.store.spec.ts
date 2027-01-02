import { TestBed } from '@angular/core/testing';

import { configureTab, OWNER, WORLD } from '../../testing/container-tab.testing';

import { ContainerActionsStore } from './container-actions.store';

const [CONTAINER, SINGLE, TASK] = WORLD.containers;
const [PROJECT, SPLIT] = WORLD.composeProjects;

describe('ContainerActionsStore', () => {
  it('starts at once and asks before anything that interrupts', () => {
    const { call } = configureTab({}, true);
    const store = TestBed.inject(ContainerActionsStore);

    store.runContainerAction(SINGLE, 'start');
    expect(call('runContainerAction')).toHaveBeenCalledWith('ctr-2', 'start');
    store.runContainerAction(CONTAINER, 'stop');
    expect([store.confirmOpen(), store.confirmation()?.danger]).toEqual([true, true]);
    store.cancel();
    store.confirm();
    expect(call('runContainerAction')).toHaveBeenCalledTimes(1);
    store.runContainerAction(CONTAINER, 'restart');
    store.confirm();
    expect(call('runContainerAction')).toHaveBeenLastCalledWith('ctr-1', 'restart');
    expect([store.confirmOpen(), store.confirmation()]).toEqual([false, null]);
  });

  it('deploys and removes the project it asked about', () => {
    const { call } = configureTab({}, true);
    const store = TestBed.inject(ContainerActionsStore);

    store.askRedeploy(PROJECT);
    store.redeploy({ pull: true, renewVolumes: false });
    store.askRemoveCompose(SPLIT);
    store.removeCompose(true);
    expect(call('redeployCompose')).toHaveBeenCalledWith('shop', { pull: true, renewVolumes: false });
    expect(call('removeCompose')).toHaveBeenCalledWith('split', true);
    expect([store.redeployOpen(), store.removeComposeOpen()]).toEqual([false, false]);
  });

  it('decides where the limits of a container are changed', () => {
    configureTab({}, true);

    const store = TestBed.inject(ContainerActionsStore);

    expect(store.containerLimits(SINGLE)?.kind).toBe('container');
    expect(store.containerLimits(CONTAINER)).toMatchObject({ kind: 'compose', name: 'shop' });
    expect(store.containerLimits({ ...SINGLE, owner: OWNER })).toBeNull();
    expect(store.containerLimits(TASK)).toBeNull();
    expect([store.composeLimits(SPLIT), store.composeLimits({ ...PROJECT, owner: OWNER })]).toEqual([null, null]);
    store.openLimits(null);
    expect(store.limitsOpen()).toBe(false);
    store.openLimits(store.composeLimits(PROJECT));
    expect([store.limitsOpen(), store.limitsTarget()?.kind]).toEqual([true, 'compose']);
  });
});
