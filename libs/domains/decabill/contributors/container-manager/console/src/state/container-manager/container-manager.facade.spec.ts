import { TestBed } from '@angular/core/testing';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { firstValueFrom } from 'rxjs';

import { CONTAINER_MANAGER_FEATURE_KEY } from '../../constants/container-manager.constants';
import { RESOURCES } from '../../testing/container-manager.testing';

import {
  clearContainerManager,
  clearResourceActionError,
  closeComposeEditor,
  enterContainerManager,
  installDocker,
  loadResources,
  openComposeEditor,
  redeployCompose,
  removeCompose,
  removeResource,
  runContainerAction,
  saveCompose,
  selectResource,
  setStatsHistoryRange,
} from './container-manager.actions';
import { ContainerManagerFacade } from './container-manager.facade';
import { initialContainerManagerState } from './container-manager.reducer';

describe('ContainerManagerFacade', () => {
  let facade: ContainerManagerFacade;
  let dispatch: jest.SpyInstance;

  beforeEach(() => {
    const state = { ...initialContainerManagerState, resources: RESOURCES, pendingAction: 'image:1' };

    TestBed.configureTestingModule({
      providers: [
        ContainerManagerFacade,
        provideMockStore({ initialState: { [CONTAINER_MANAGER_FEATURE_KEY]: state } }),
      ],
    });
    facade = TestBed.inject(ContainerManagerFacade);
    dispatch = jest.spyOn(TestBed.inject(MockStore), 'dispatch');
  });

  it('reads the state', async () => {
    await expect(firstValueFrom(facade.resources$)).resolves.toBe(RESOURCES);
    await expect(firstValueFrom(facade.pendingAction$)).resolves.toBe('image:1');
    await expect(firstValueFrom(facade.composeEditor$)).resolves.toBeNull();
  });

  it('dispatches what the tab asks for', () => {
    const files = { composeYaml: '', env: '', pull: true, renewVolumes: false };
    const options = { pull: true, renewVolumes: false };

    facade.enter('s1', 'i1');
    facade.reload();
    facade.select({ type: 'image', id: '1' });
    facade.setStatsHistoryRange('24h', true);
    facade.runContainerAction('c1', 'stop');
    facade.removeResource('volume', 'v1');
    facade.clearActionError();
    facade.openComposeEditor(null);
    facade.closeComposeEditor();
    facade.saveCompose('shop', true, files);
    facade.redeployCompose('shop', options);
    facade.removeCompose('shop', true);
    facade.installDocker();
    facade.clear();
    expect(dispatch.mock.calls.map(([action]) => action)).toEqual([
      enterContainerManager({ subscriptionId: 's1', itemId: 'i1', adminMode: false }),
      loadResources({ silent: true }),
      selectResource({ ref: { type: 'image', id: '1' } }),
      setStatsHistoryRange({ range: '24h', adminMode: true }),
      runContainerAction({ containerId: 'c1', action: 'stop' }),
      removeResource({ resourceType: 'volume', resourceId: 'v1' }),
      clearResourceActionError(),
      openComposeEditor({ name: null }),
      closeComposeEditor(),
      saveCompose({ name: 'shop', create: true, input: files }),
      redeployCompose({ name: 'shop', options }),
      removeCompose({ name: 'shop', volumes: true }),
      installDocker(),
      clearContainerManager(),
    ]);
  });
});
