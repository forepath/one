import { createReducer, on } from '@ngrx/store';

import type { ScriptResponse } from '../../types/billing.types';

import {
  clearSelectedScript,
  createScript,
  createScriptFailure,
  createScriptSuccess,
  deleteScript,
  deleteScriptFailure,
  deleteScriptSuccess,
  loadScript,
  loadScriptFailure,
  loadScripts,
  loadScriptsBatch,
  loadScriptsFailure,
  loadScriptsSuccess,
  loadScriptSuccess,
  updateScript,
  updateScriptFailure,
  updateScriptSuccess,
} from './scripts.actions';

export interface ScriptsState {
  entities: ScriptResponse[];
  selectedScript: ScriptResponse | null;
  loading: boolean;
  loadingScript: boolean;
  creating: boolean;
  updating: boolean;
  deleting: boolean;
  error: string | null;
  /** Failure of the last mutation (shown as a toast or inline in the open modal); `error` is for loads only. */
  mutationError: string | null;
}

export const initialScriptsState: ScriptsState = {
  entities: [],
  selectedScript: null,
  loading: false,
  loadingScript: false,
  creating: false,
  updating: false,
  deleting: false,
  error: null,
  mutationError: null,
};

export const scriptsReducer = createReducer(
  initialScriptsState,
  on(loadScripts, (state) => ({ ...state, entities: [], loading: true, error: null })),
  on(loadScriptsBatch, (state, { accumulatedScripts }) => ({
    ...state,
    entities: accumulatedScripts,
    loading: true,
    error: null,
  })),
  on(loadScriptsSuccess, (state, { scripts }) => ({
    ...state,
    entities: scripts,
    loading: false,
    error: null,
  })),
  on(loadScriptsFailure, (state, { error }) => ({ ...state, loading: false, error })),
  on(loadScript, (state) => ({ ...state, loadingScript: true, error: null })),
  on(loadScriptSuccess, (state, { script }) => {
    const existingIndex = state.entities.findIndex((c) => c.id === script.id);
    const entities =
      existingIndex >= 0 ? state.entities.map((c) => (c.id === script.id ? script : c)) : [...state.entities, script];

    return {
      ...state,
      entities,
      selectedScript: script,
      loadingScript: false,
      error: null,
    };
  }),
  on(loadScriptFailure, (state, { error }) => ({ ...state, loadingScript: false, error })),
  on(createScript, (state) => ({ ...state, creating: true, mutationError: null })),
  on(createScriptSuccess, (state, { script }) => ({
    ...state,
    entities: [...state.entities, script],
    selectedScript: script,
    creating: false,
    mutationError: null,
  })),
  on(createScriptFailure, (state, { error }) => ({ ...state, creating: false, mutationError: error })),
  on(updateScript, (state) => ({ ...state, updating: true, mutationError: null })),
  on(updateScriptSuccess, (state, { script }) => ({
    ...state,
    entities: state.entities.map((c) => (c.id === script.id ? script : c)),
    selectedScript: state.selectedScript?.id === script.id ? script : state.selectedScript,
    updating: false,
    mutationError: null,
  })),
  on(updateScriptFailure, (state, { error }) => ({ ...state, updating: false, mutationError: error })),
  on(deleteScript, (state) => ({ ...state, deleting: true, mutationError: null })),
  on(deleteScriptSuccess, (state, { id }) => ({
    ...state,
    entities: state.entities.filter((c) => c.id !== id),
    selectedScript: state.selectedScript?.id === id ? null : state.selectedScript,
    deleting: false,
    mutationError: null,
  })),
  on(deleteScriptFailure, (state, { error }) => ({ ...state, deleting: false, mutationError: error })),
  on(clearSelectedScript, (state) => ({ ...state, selectedScript: null })),
);
