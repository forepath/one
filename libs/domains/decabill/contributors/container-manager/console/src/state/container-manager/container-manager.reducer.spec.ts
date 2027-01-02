import { RESOURCES } from '../../testing/container-manager.testing';

import {
  clearContainerManager,
  enterContainerManager,
  loadComposeFilesSuccess,
  loadLogsSuccess,
  openComposeEditor,
  saveCompose,
  loadResources,
  loadResourcesFailure,
  loadResourcesSuccess,
  removeResource,
  resourceActionFailure,
  resourceActionSuccess,
  runContainerAction,
  selectResource,
  setStatsHistoryRange,
} from './container-manager.actions';
import { containerManagerReducer, initialContainerManagerState, resourceExists } from './container-manager.reducer';

describe('containerManagerReducer', () => {
  const entered = containerManagerReducer(
    initialContainerManagerState,
    enterContainerManager({ subscriptionId: 'sub-1', itemId: 'item-1', adminMode: true }),
  );

  it('enters with a loading list and no selection', () => {
    expect(entered).toEqual(
      expect.objectContaining({ subscriptionId: 'sub-1', adminMode: true, loadingResources: true, selected: null }),
    );
  });

  it('keeps the listing while reloading', () => {
    const loaded = containerManagerReducer(entered, loadResourcesSuccess({ response: RESOURCES }));
    const reloading = containerManagerReducer(loaded, loadResources({ silent: true }));

    expect(reloading).toEqual(expect.objectContaining({ loadingResources: true, resources: RESOURCES }));
  });

  it('stores resources and drops a selection that no longer exists', () => {
    const selected = containerManagerReducer(
      { ...entered, selected: { type: 'volume', id: 'gone' } },
      loadResourcesSuccess({ response: RESOURCES }),
    );

    expect(selected.resources).toBe(RESOURCES);
    expect(selected.selected).toBeNull();

    const kept = containerManagerReducer(
      { ...entered, selected: { type: 'compose', id: 'shop' } },
      loadResourcesSuccess({ response: RESOURCES }),
    );

    expect(kept.selected).toEqual({ type: 'compose', id: 'shop' });
  });

  it('records load failures', () => {
    expect(containerManagerReducer(entered, loadResourcesFailure({ error: 'ssh' }))).toEqual(
      expect.objectContaining({ error: 'ssh', loadingResources: false }),
    );
  });

  it('clears logs when another container opens, keeps them for the same one', () => {
    const withLogs = containerManagerReducer(
      entered,
      loadLogsSuccess({
        response: { containerId: 'ctr-1', lines: ['a'], collectedAt: 'now', truncated: false, tail: 200 },
      }),
    );

    expect(
      containerManagerReducer(withLogs, selectResource({ ref: { type: 'container', id: 'ctr-1' } })).logLines,
    ).toEqual(['a']);
    expect(
      containerManagerReducer(withLogs, selectResource({ ref: { type: 'container', id: 'ctr-2' } })).logLines,
    ).toEqual([]);
  });

  it('tracks pending actions and their outcome', () => {
    const running = containerManagerReducer(entered, runContainerAction({ containerId: 'ctr-1', action: 'stop' }));

    expect(running.pendingAction).toBe('container:ctr-1');
    expect(containerManagerReducer(running, resourceActionFailure({ error: 'in use' }))).toEqual(
      expect.objectContaining({ pendingAction: null, actionError: 'in use' }),
    );
  });

  it('closes the details of a removed resource', () => {
    const removing = containerManagerReducer(
      { ...entered, selected: { type: 'volume', id: 'shop_data' } },
      removeResource({ resourceType: 'volume', resourceId: 'shop_data' }),
    );
    const removed = containerManagerReducer(
      removing,
      resourceActionSuccess({
        response: { action: 'remove', resourceType: 'volume', resourceId: 'shop_data', performedAt: 'now' },
      }),
    );

    expect(removing.pendingAction).toBe('volume:shop_data');
    expect(removed).toEqual(expect.objectContaining({ pendingAction: null, selected: null }));
  });

  it('sets the history range and resets on clear', () => {
    const ranged = containerManagerReducer(entered, setStatsHistoryRange({ range: '7d' }));

    expect(ranged.statsHistoryRange).toBe('7d');
    expect(containerManagerReducer(ranged, clearContainerManager())).toEqual(initialContainerManagerState);
  });

  it('finds every resource type by its reference', () => {
    expect(resourceExists(RESOURCES, { type: 'compose', id: 'shop' })).toBe(true);
    expect(resourceExists(RESOURCES, { type: 'container', id: 'ctr-1' })).toBe(true);
    expect(resourceExists(RESOURCES, { type: 'image', id: 'sha256:img' })).toBe(true);
    expect(resourceExists(RESOURCES, { type: 'volume', id: 'shop_data' })).toBe(true);
    expect(resourceExists(RESOURCES, { type: 'network', id: 'net-1' })).toBe(true);
    expect(resourceExists(RESOURCES, { type: 'network', id: 'other' })).toBe(false);
  });

  it('opens the compose editor, fills it and opens the saved project', () => {
    const editing = containerManagerReducer(entered, openComposeEditor({ name: 'demo' }));

    expect(editing.composeEditor).toEqual({ name: 'demo', files: null, loading: true });

    const files = {
      name: 'demo',
      directory: '/srv/demo',
      configFiles: ['/srv/demo/compose.yaml'],
      editable: true,
      managed: false,
      composeYaml: 'services: {}',
      env: '',
      lastDeployedAt: null,
    };
    const loaded = containerManagerReducer(editing, loadComposeFilesSuccess({ files }));
    const saving = containerManagerReducer(
      loaded,
      saveCompose({ name: 'demo', create: false, input: { composeYaml: 'services: {}', env: '' } }),
    );
    const saved = containerManagerReducer(
      saving,
      resourceActionSuccess({
        response: { action: 'update', resourceType: 'compose', resourceId: 'demo', performedAt: 'now' },
      }),
    );

    expect(loaded.composeEditor?.files).toBe(files);
    expect(saving.pendingAction).toBe('compose:demo');
    expect(saved).toEqual(
      expect.objectContaining({ composeEditor: null, selected: { type: 'compose', id: 'demo' }, pendingAction: null }),
    );
  });

  it('keeps the editor open with the error when saving fails, and closes it when another resource opens', () => {
    const editing = containerManagerReducer(entered, openComposeEditor({ name: null }));
    const failed = containerManagerReducer(editing, resourceActionFailure({ error: 'invalid compose file' }));

    expect(failed.composeEditor).toEqual({ name: null, files: null, loading: false });
    expect(failed.actionError).toBe('invalid compose file');
    expect(
      containerManagerReducer(failed, selectResource({ ref: { type: 'container', id: 'ctr-1' } })).composeEditor,
    ).toBeNull();
  });
});
