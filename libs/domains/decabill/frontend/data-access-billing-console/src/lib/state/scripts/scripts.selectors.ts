import { createFeatureSelector, createSelector } from '@ngrx/store';

import { ScriptsState } from './scripts.reducer';

export const selectScriptsState = createFeatureSelector<ScriptsState>('scripts');

export const selectScriptsEntities = createSelector(selectScriptsState, (state) => state.entities);

export const selectActiveScripts = createSelector(selectScriptsEntities, (entities) =>
  entities.filter((c) => c.isActive),
);

export const selectSelectedScript = createSelector(selectScriptsState, (state) => state.selectedScript);

export const selectScriptsLoading = createSelector(selectScriptsState, (state) => state.loading);

export const selectScriptLoading = createSelector(selectScriptsState, (state) => state.loadingScript);

export const selectScriptsCreating = createSelector(selectScriptsState, (state) => state.creating);

export const selectScriptsUpdating = createSelector(selectScriptsState, (state) => state.updating);

export const selectScriptsDeleting = createSelector(selectScriptsState, (state) => state.deleting);

export const selectScriptsError = createSelector(selectScriptsState, (state) => state.error);

export const selectScriptsMutationError = createSelector(selectScriptsState, (state) => state.mutationError);

export const selectScriptsLoadingAny = createSelector(
  selectScriptsState,
  (state) => state.loading || state.loadingScript || state.creating || state.updating || state.deleting,
);

export const selectScriptById = (id: string) =>
  createSelector(selectScriptsEntities, (entities) => entities.find((c) => c.id === id));
