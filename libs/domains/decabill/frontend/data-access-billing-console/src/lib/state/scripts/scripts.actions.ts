import { createAction, props } from '@ngrx/store';

import type { ScriptResponse, CreateScriptDto, ListParams, UpdateScriptDto } from '../../types/billing.types';

export const loadScripts = createAction('[Scripts] Load Scripts', props<{ params?: ListParams }>());

export const loadScriptsSuccess = createAction(
  '[Scripts] Load Scripts Success',
  props<{ scripts: ScriptResponse[] }>(),
);

export const loadScriptsFailure = createAction('[Scripts] Load Scripts Failure', props<{ error: string }>());

export const loadScriptsBatch = createAction(
  '[Scripts] Load Scripts Batch',
  props<{ offset: number; accumulatedScripts: ScriptResponse[]; params?: ListParams }>(),
);

export const loadScript = createAction('[Scripts] Load Script', props<{ id: string }>());

export const loadScriptSuccess = createAction('[Scripts] Load Script Success', props<{ script: ScriptResponse }>());

export const loadScriptFailure = createAction('[Scripts] Load Script Failure', props<{ error: string }>());

export const createScript = createAction('[Scripts] Create Script', props<{ script: CreateScriptDto }>());

export const createScriptSuccess = createAction('[Scripts] Create Script Success', props<{ script: ScriptResponse }>());

export const createScriptFailure = createAction('[Scripts] Create Script Failure', props<{ error: string }>());

export const updateScript = createAction('[Scripts] Update Script', props<{ id: string; script: UpdateScriptDto }>());

export const updateScriptSuccess = createAction('[Scripts] Update Script Success', props<{ script: ScriptResponse }>());

export const updateScriptFailure = createAction('[Scripts] Update Script Failure', props<{ error: string }>());

export const deleteScript = createAction('[Scripts] Delete Script', props<{ id: string }>());

export const deleteScriptSuccess = createAction('[Scripts] Delete Script Success', props<{ id: string }>());

export const deleteScriptFailure = createAction('[Scripts] Delete Script Failure', props<{ error: string }>());

export const clearSelectedScript = createAction('[Scripts] Clear Selected Script');
