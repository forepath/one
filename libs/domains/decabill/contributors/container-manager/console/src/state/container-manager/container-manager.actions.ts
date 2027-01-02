import type { MetricRange } from '@forepath/decabill/frontend/ui-server-resources';
import { createAction, props } from '@ngrx/store';

import type {
  ContainerManagerActionResponse,
  ContainerManagerComposeDeployOptions,
  ContainerManagerComposeFiles,
  ContainerManagerComposeSave,
  ContainerManagerContainerAction,
  ContainerManagerLogsResponse,
  ContainerManagerRemovableType,
  ContainerManagerResourceRef,
  ContainerManagerResourcesResponse,
  ContainerManagerStatsHistoryResponse,
} from '../../types/container-manager.types';

export const enterContainerManager = createAction(
  '[Container Manager] Enter',
  props<{ subscriptionId: string; itemId: string; adminMode?: boolean }>(),
);

/** Reloads every Docker resource (`silent`: triggered by the console itself, e.g. after an action). */
export const loadResources = createAction('[Container Manager] Load Resources', props<{ silent?: boolean }>());
export const loadResourcesSuccess = createAction(
  '[Container Manager] Load Resources Success',
  props<{ response: ContainerManagerResourcesResponse }>(),
);
export const loadResourcesFailure = createAction(
  '[Container Manager] Load Resources Failure',
  props<{ error: string; dockerMissing?: { installing: boolean } }>(),
);
/** Installs Docker on the host in the background (the listing reported none). */
export const installDocker = createAction('[Container Manager] Install Docker');
export const installDockerStarted = createAction('[Container Manager] Install Docker Started');
export const installDockerFailure = createAction(
  '[Container Manager] Install Docker Failure',
  props<{ error: string }>(),
);

/** Opens a resource of the list (null: back to the list). */
export const selectResource = createAction(
  '[Container Manager] Select Resource',
  props<{ ref: ContainerManagerResourceRef | null }>(),
);

/** Time range of the CPU / memory history charts (default 1 hour). */
export const setStatsHistoryRange = createAction(
  '[Container Manager] Set Stats History Range',
  props<{ range: MetricRange; adminMode?: boolean }>(),
);
export const loadStatsHistory = createAction(
  '[Container Manager] Load Stats History',
  props<{ containerId: string; adminMode?: boolean }>(),
);
export const loadStatsHistorySuccess = createAction(
  '[Container Manager] Load Stats History Success',
  props<{ response: ContainerManagerStatsHistoryResponse }>(),
);
export const loadStatsHistoryFailure = createAction(
  '[Container Manager] Load Stats History Failure',
  props<{ error: string }>(),
);

export const loadLogs = createAction(
  '[Container Manager] Load Logs',
  props<{ containerId: string; adminMode?: boolean; silent?: boolean }>(),
);
export const loadLogsSuccess = createAction(
  '[Container Manager] Load Logs Success',
  props<{ response: ContainerManagerLogsResponse }>(),
);
export const loadLogsFailure = createAction(
  '[Container Manager] Load Logs Failure',
  props<{ error: string; silent?: boolean }>(),
);

export const runContainerAction = createAction(
  '[Container Manager] Run Container Action',
  props<{ containerId: string; action: ContainerManagerContainerAction }>(),
);
export const removeResource = createAction(
  '[Container Manager] Remove Resource',
  props<{ resourceType: ContainerManagerRemovableType; resourceId: string }>(),
);
export const resourceActionSuccess = createAction(
  '[Container Manager] Resource Action Success',
  props<{ response: ContainerManagerActionResponse }>(),
);
export const resourceActionFailure = createAction(
  '[Container Manager] Resource Action Failure',
  props<{ error: string }>(),
);
export const clearResourceActionError = createAction('[Container Manager] Clear Resource Action Error');

/** Opens the compose editor: a new project (`name: null`) or an existing one (its files are loaded). */
export const openComposeEditor = createAction(
  '[Container Manager] Open Compose Editor',
  props<{ name: string | null }>(),
);
export const closeComposeEditor = createAction('[Container Manager] Close Compose Editor');
export const loadComposeFilesSuccess = createAction(
  '[Container Manager] Load Compose Files Success',
  props<{ files: ContainerManagerComposeFiles }>(),
);
export const loadComposeFilesFailure = createAction(
  '[Container Manager] Load Compose Files Failure',
  props<{ error: string }>(),
);
/** Create (`name` new) or update (`create: false`): validate, optional pull, `up -d`. */
export const saveCompose = createAction(
  '[Container Manager] Save Compose',
  props<{ name: string; create: boolean; input: ContainerManagerComposeSave }>(),
);
export const redeployCompose = createAction(
  '[Container Manager] Redeploy Compose',
  props<{ name: string; options: ContainerManagerComposeDeployOptions }>(),
);
export const removeCompose = createAction(
  '[Container Manager] Remove Compose',
  props<{ name: string; volumes: boolean }>(),
);

export const clearContainerManager = createAction('[Container Manager] Clear');
