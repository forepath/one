import type { SettingsOverviewResponse, SettingStateView } from '@forepath/settings-api';
import { createReducer, on } from '@ngrx/store';

import type { SettingChange, SettingDraft, SettingsTarget } from '../../types/setting-change.types';

import { SettingsActions } from './settings.actions';

export const SETTINGS_STATE = 'adminSettings';

export interface SettingsState {
  overview: SettingsOverviewResponse | null;
  /** The level that was chosen last. It may still be loading. */
  target: SettingsTarget | null;
  isLoading: boolean;
  error: string | null;
  drafts: Record<string, SettingDraft>;
  /** Settings that are being saved. */
  pendingKeys: readonly string[];
  settingErrors: Record<string, string>;
  /** The change that was refused, because somebody else was faster. */
  conflict: SettingChange | null;
}

export const INITIAL_SETTINGS_STATE: SettingsState = {
  overview: null,
  target: null,
  isLoading: false,
  error: null,
  drafts: {},
  pendingKeys: [],
  settingErrors: {},
  conflict: null,
};

const toTarget = ({ level, tenantId }: SettingsOverviewResponse): SettingsTarget => ({ level, tenantId });

/** Answers can arrive after the person has chosen another level. */
function isShown({ overview }: SettingsState, { target }: SettingChange): boolean {
  return overview?.level === target.level && (overview.tenantId ?? null) === (target.tenantId ?? null);
}

function withoutKey<T>(record: Record<string, T>, key: string): Record<string, T> {
  return Object.fromEntries(Object.entries(record).filter(([entry]) => entry !== key));
}

function withSetting(state: SettingsState, setting: SettingStateView): SettingsState {
  if (!state.overview) return state;

  const settings = state.overview.settings.map((entry) => (entry.key === setting.key ? setting : entry));

  return { ...state, overview: { ...state.overview, settings } };
}

function withoutPending(state: SettingsState, key: string): SettingsState {
  return { ...state, pendingKeys: state.pendingKeys.filter((entry) => entry !== key) };
}

/** What was typed while the change was being saved stays, on top of the saved value. */
function withoutSavedDraft(state: SettingsState, { key, value }: SettingChange, version: string): SettingsState {
  const draft = state.drafts[key];

  if (!draft) return state;

  const isSaved = value === null || draft.value === value;

  return {
    ...state,
    drafts: isSaved ? withoutKey(state.drafts, key) : { ...state.drafts, [key]: { ...draft, version } },
  };
}

export const settingsReducer = createReducer<SettingsState>(
  INITIAL_SETTINGS_STATE,
  on(SettingsActions.loadSettings, (state, { target }) => ({
    ...INITIAL_SETTINGS_STATE,
    overview: state.overview,
    target,
    isLoading: true,
  })),
  on(SettingsActions.loadSettingsSuccess, (state, { overview }) => ({
    ...state,
    overview,
    target: toTarget(overview),
    isLoading: false,
    error: null,
  })),
  on(SettingsActions.loadSettingsFailure, (state, { error }) => ({
    ...state,
    target: state.overview && toTarget(state.overview),
    isLoading: false,
    error,
  })),
  on(SettingsActions.editSetting, (state, { key, draft }) => ({
    ...state,
    drafts: draft ? { ...state.drafts, [key]: draft } : withoutKey(state.drafts, key),
    settingErrors: withoutKey(state.settingErrors, key),
  })),
  on(SettingsActions.refuseInput, (state, { key, error }) => ({
    ...state,
    settingErrors: { ...state.settingErrors, [key]: error },
  })),
  on(SettingsActions.changeSetting, (state, { change: { key } }) => ({
    ...state,
    pendingKeys: [...state.pendingKeys, key],
    settingErrors: withoutKey(state.settingErrors, key),
    conflict: null,
  })),
  on(SettingsActions.changeSettingSuccess, (state, { change, setting }) =>
    isShown(state, change)
      ? withoutSavedDraft(withSetting(withoutPending(state, change.key), setting), change, setting.version)
      : state,
  ),
  on(SettingsActions.changeSettingFailure, (state, { change, error }) =>
    isShown(state, change)
      ? { ...withoutPending(state, change.key), settingErrors: { ...state.settingErrors, [change.key]: error } }
      : state,
  ),
  on(SettingsActions.changeSettingConflict, (state, { change, current }) =>
    isShown(state, change) ? { ...withSetting(withoutPending(state, change.key), current), conflict: change } : state,
  ),
  on(SettingsActions.closeConflict, (state) => ({ ...state, conflict: null })),
);
