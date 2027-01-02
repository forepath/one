import { createFeatureSelector, createSelector } from '@ngrx/store';

import { SETTINGS_STATE, type SettingsState } from './settings.reducer';

const selectSettingsState = createFeatureSelector<SettingsState>(SETTINGS_STATE);

export const selectOverview = createSelector(selectSettingsState, ({ overview }) => overview);
export const selectTarget = createSelector(selectSettingsState, ({ target }) => target);
export const selectIsLoading = createSelector(selectSettingsState, ({ isLoading }) => isLoading);
export const selectSettingsError = createSelector(selectSettingsState, ({ error }) => error);
export const selectDrafts = createSelector(selectSettingsState, ({ drafts }) => drafts);
export const selectPendingKeys = createSelector(selectSettingsState, ({ pendingKeys }) => pendingKeys);
export const selectSettingErrors = createSelector(selectSettingsState, ({ settingErrors }) => settingErrors);
export const selectConflict = createSelector(selectSettingsState, ({ conflict }) => conflict);
