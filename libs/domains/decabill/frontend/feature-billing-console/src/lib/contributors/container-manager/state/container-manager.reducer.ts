import type { MetricRange } from '@forepath/decabill/frontend/data-access-billing-console';
import { createReducer, on } from '@ngrx/store';

import type {
  ContainerManagerComposeFiles,
  ContainerManagerResourceRef,
  ContainerManagerResourcesResponse,
  ContainerManagerStatsHistoryPoint,
} from '../container-manager.types';

import {
  clearContainerManager,
  clearResourceActionError,
  closeComposeEditor,
  loadComposeFilesFailure,
  loadComposeFilesSuccess,
  openComposeEditor,
  redeployCompose,
  removeCompose,
  saveCompose,
  enterContainerManager,
  installDocker,
  installDockerFailure,
  installDockerStarted,
  loadLogs,
  loadLogsFailure,
  loadLogsSuccess,
  loadResources,
  loadResourcesFailure,
  loadResourcesSuccess,
  loadStatsHistory,
  loadStatsHistoryFailure,
  loadStatsHistorySuccess,
  removeResource,
  resourceActionFailure,
  resourceActionSuccess,
  runContainerAction,
  selectResource,
  setStatsHistoryRange,
} from './container-manager.actions';

export interface ContainerManagerState {
  subscriptionId: string | null;
  itemId: string | null;
  adminMode: boolean;
  resources: ContainerManagerResourcesResponse | null;
  selected: ContainerManagerResourceRef | null;
  statsHistoryContainerId: string | null;
  statsHistoryPoints: ContainerManagerStatsHistoryPoint[];
  statsHistoryRange: MetricRange;
  logsContainerId: string | null;
  logLines: string[];
  logsCollectedAt: string | null;
  logsTruncated: boolean;
  loadingResources: boolean;
  loadingStatsHistory: boolean;
  loadingLogs: boolean;
  /** Key (`type:id`) of the resource an action runs on. */
  pendingAction: string | null;
  actionError: string | null;
  /** Compose editor (main column): a new project (`name: null`) or the files of an existing one. */
  composeEditor: { name: string | null; files: ContainerManagerComposeFiles | null; loading: boolean } | null;
  /** The host has no Docker (`installing`: a setup runs). */
  dockerMissing: { installing: boolean } | null;
  error: string | null;
}

export const initialContainerManagerState: ContainerManagerState = {
  subscriptionId: null,
  itemId: null,
  adminMode: false,
  resources: null,
  selected: null,
  statsHistoryContainerId: null,
  statsHistoryPoints: [],
  statsHistoryRange: '1h',
  logsContainerId: null,
  logLines: [],
  logsCollectedAt: null,
  logsTruncated: false,
  loadingResources: false,
  loadingStatsHistory: false,
  loadingLogs: false,
  pendingAction: null,
  actionError: null,
  composeEditor: null,
  dockerMissing: null,
  error: null,
};

/** Whether a resource of the reference still exists in the listing. */
export function resourceExists(
  resources: ContainerManagerResourcesResponse,
  ref: ContainerManagerResourceRef,
): boolean {
  switch (ref.type) {
    case 'compose':
      return resources.composeProjects.some((project) => project.name === ref.id);
    case 'container':
      return resources.containers.some((container) => container.id === ref.id);
    case 'image':
      return resources.images.some((image) => image.id === ref.id);
    case 'volume':
      return resources.volumes.some((volume) => volume.name === ref.id);
    case 'network':
      return resources.networks.some((network) => network.id === ref.id);
  }
}

export const containerManagerReducer = createReducer(
  initialContainerManagerState,
  on(enterContainerManager, (_state, { subscriptionId, itemId, adminMode }) => ({
    ...initialContainerManagerState,
    subscriptionId,
    itemId,
    adminMode: adminMode === true,
    loadingResources: true,
  })),
  // The list only gives way to the loading state before the first listing; later reloads keep it on screen.
  on(loadResources, (state) => ({ ...state, loadingResources: true, error: null })),
  on(loadResourcesSuccess, (state, { response }) => ({
    ...state,
    resources: response,
    dockerMissing: null,
    selected: state.selected && resourceExists(response, state.selected) ? state.selected : null,
    loadingResources: false,
    error: null,
  })),
  on(loadResourcesFailure, (state, { error, dockerMissing }) => ({
    ...state,
    loadingResources: false,
    // A missing Docker is shown in the list (with "Install Docker"), not as an error banner.
    dockerMissing: dockerMissing ?? null,
    error: dockerMissing ? null : error,
  })),
  on(installDocker, (state) => ({ ...state, dockerMissing: { installing: true }, actionError: null })),
  on(installDockerStarted, (state) => ({ ...state, dockerMissing: { installing: true } })),
  on(installDockerFailure, (state, { error }) => ({
    ...state,
    dockerMissing: { installing: false },
    actionError: error,
  })),
  on(selectResource, (state, { ref }) => {
    if (state.composeEditor) {
      state = { ...state, composeEditor: null };
    }

    const containerId = ref?.type === 'container' ? ref.id : null;
    const sameLogs = containerId !== null && containerId === state.logsContainerId;

    return {
      ...state,
      selected: ref,
      actionError: null,
      logLines: sameLogs ? state.logLines : [],
      logsCollectedAt: sameLogs ? state.logsCollectedAt : null,
      logsTruncated: sameLogs ? state.logsTruncated : false,
      statsHistoryPoints: containerId === state.statsHistoryContainerId ? state.statsHistoryPoints : [],
    };
  }),
  on(setStatsHistoryRange, (state, { range }) => ({ ...state, statsHistoryRange: range })),
  on(loadStatsHistory, (state, { containerId }) => ({
    ...state,
    statsHistoryContainerId: containerId,
    loadingStatsHistory: true,
  })),
  on(loadStatsHistorySuccess, (state, { response }) => ({
    ...state,
    statsHistoryContainerId: response.containerId,
    statsHistoryPoints: response.points ?? [],
    loadingStatsHistory: false,
  })),
  on(loadStatsHistoryFailure, (state, { error }) => ({ ...state, loadingStatsHistory: false, error })),
  on(loadLogs, (state, { containerId, silent }) => ({
    ...state,
    logsContainerId: containerId,
    loadingLogs: silent === true ? state.loadingLogs : true,
  })),
  on(loadLogsSuccess, (state, { response }) => ({
    ...state,
    logsContainerId: response.containerId,
    logLines: response.lines ?? [],
    logsCollectedAt: response.collectedAt ?? null,
    logsTruncated: response.truncated === true,
    loadingLogs: false,
  })),
  on(loadLogsFailure, (state, { error, silent }) => ({
    ...state,
    loadingLogs: false,
    error: silent === true ? state.error : error,
  })),
  on(runContainerAction, (state, { containerId }) => ({
    ...state,
    pendingAction: `container:${containerId}`,
    actionError: null,
  })),
  on(removeResource, (state, { resourceType, resourceId }) => ({
    ...state,
    pendingAction: `${resourceType}:${resourceId}`,
    actionError: null,
  })),
  on(resourceActionSuccess, (state, { response }) => {
    const saved = response.resourceType === 'compose' && (response.action === 'create' || response.action === 'update');
    const removed =
      response.action === 'remove' &&
      state.selected?.type === response.resourceType &&
      state.selected.id === response.resourceId;

    return {
      ...state,
      pendingAction: null,
      // A saved project closes the editor and opens its details.
      composeEditor: saved ? null : state.composeEditor,
      selected: saved ? { type: 'compose' as const, id: response.resourceId } : removed ? null : state.selected,
    };
  }),
  on(resourceActionFailure, (state, { error }) => ({ ...state, pendingAction: null, actionError: error })),
  on(clearResourceActionError, (state) => ({ ...state, actionError: null })),
  on(openComposeEditor, (state, { name }) => ({
    ...state,
    actionError: null,
    composeEditor: { name, files: null, loading: name !== null },
  })),
  on(closeComposeEditor, (state) => ({ ...state, composeEditor: null, actionError: null })),
  on(loadComposeFilesSuccess, (state, { files }) => ({
    ...state,
    composeEditor: state.composeEditor ? { ...state.composeEditor, files, loading: false } : null,
  })),
  on(loadComposeFilesFailure, (state, { error }) => ({
    ...state,
    actionError: error,
    composeEditor: state.composeEditor ? { ...state.composeEditor, loading: false } : null,
  })),
  on(saveCompose, (state, { name, create }) => ({
    ...state,
    pendingAction: create ? 'compose:new' : `compose:${name}`,
    actionError: null,
  })),
  on(redeployCompose, removeCompose, (state, { name }) => ({
    ...state,
    pendingAction: `compose:${name}`,
    actionError: null,
  })),
  on(clearContainerManager, () => initialContainerManagerState),
);
