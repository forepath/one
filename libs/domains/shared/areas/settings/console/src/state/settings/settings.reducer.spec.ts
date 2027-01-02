import { createTestOverview, createTestSetting } from '../../testing/settings.testing';
import type { SettingChange } from '../../types/setting-change.types';

import { SettingsActions } from './settings.actions';
import { INITIAL_SETTINGS_STATE, settingsReducer } from './settings.reducer';

describe('state of the settings', () => {
  const overview = createTestOverview({ level: 'tenant', tenantId: 'acme' });
  const loaded = settingsReducer(INITIAL_SETTINGS_STATE, SettingsActions.loadSettingsSuccess({ overview }));
  const change: SettingChange = {
    key: 'SMTP_HOST',
    value: 'mail',
    version: '0',
    target: { level: 'tenant', tenantId: 'acme' },
  };
  const typed = settingsReducer(
    loaded,
    SettingsActions.editSetting({ key: 'SMTP_HOST', draft: { value: 'mail', version: '0' } }),
  );
  const saving = settingsReducer(typed, SettingsActions.changeSetting({ change }));
  const saved = createTestSetting({ value: 'mail', hasOverride: true, version: 'v1' });
  const hostOf = (state: typeof loaded) => state.overview?.settings.find(({ key }) => key === 'SMTP_HOST');

  it('shows the level that the server chose', () => {
    const loading = settingsReducer(INITIAL_SETTINGS_STATE, SettingsActions.loadSettings({ target: null }));

    expect(loading.isLoading).toBe(true);
    expect(loaded).toMatchObject({ isLoading: false, overview, target: { level: 'tenant', tenantId: 'acme' } });
  });

  it('forgets what was typed for another level, and returns to the shown one if it cannot be loaded', () => {
    const loading = settingsReducer(typed, SettingsActions.loadSettings({ target: { level: 'global' } }));

    expect(loading).toMatchObject({ drafts: {}, target: { level: 'global' } });
    expect(settingsReducer(loading, SettingsActions.loadSettingsFailure({ error: 'offline' }))).toMatchObject({
      error: 'offline',
      target: { level: 'tenant', tenantId: 'acme' },
    });
  });

  it('keeps what was typed when the page loads again in the background', () => {
    const refreshing = settingsReducer(typed, SettingsActions.refreshSettings());

    expect(refreshing).toEqual(typed);
    expect(settingsReducer(refreshing, SettingsActions.loadSettingsSuccess({ overview })).drafts).toEqual(typed.drafts);
  });

  it('forgets a draft, and why an input was refused', () => {
    const refused = settingsReducer(typed, SettingsActions.refuseInput({ key: 'SMTP_HOST', error: 'too large' }));

    expect(refused.settingErrors).toEqual({ SMTP_HOST: 'too large' });
    expect(settingsReducer(refused, SettingsActions.editSetting({ key: 'SMTP_HOST', draft: null }))).toMatchObject({
      drafts: {},
      settingErrors: {},
    });
  });

  it('shows the saved value', () => {
    const state = settingsReducer(saving, SettingsActions.changeSettingSuccess({ change, setting: saved }));

    expect(saving.pendingKeys).toEqual(['SMTP_HOST']);
    expect(hostOf(state)).toEqual(saved);
    expect(state).toMatchObject({ pendingKeys: [], drafts: {} });
  });

  it('keeps what was typed while saving, on top of the saved value', () => {
    const typing = settingsReducer(
      saving,
      SettingsActions.editSetting({ key: 'SMTP_HOST', draft: { value: 'mail.acme', version: '0' } }),
    );

    expect(settingsReducer(typing, SettingsActions.changeSettingSuccess({ change, setting: saved })).drafts).toEqual({
      SMTP_HOST: { value: 'mail.acme', version: 'v1' },
    });
  });

  it('keeps the input when the server refuses it', () => {
    expect(settingsReducer(saving, SettingsActions.changeSettingFailure({ change, error: 'invalid' }))).toMatchObject({
      pendingKeys: [],
      settingErrors: { SMTP_HOST: 'invalid' },
      drafts: typed.drafts,
    });
  });

  it('shows the value of somebody who was faster, and keeps the input', () => {
    const current = createTestSetting({ value: 'other', hasOverride: true, version: 'v2' });
    const state = settingsReducer(saving, SettingsActions.changeSettingConflict({ change, current }));

    expect(hostOf(state)).toEqual(current);
    expect(state).toMatchObject({ pendingKeys: [], conflict: change, drafts: typed.drafts });
    expect(settingsReducer(state, SettingsActions.closeConflict()).conflict).toBeNull();
  });

  it('ignores answers for a level that is not shown any more', () => {
    const other = settingsReducer(
      INITIAL_SETTINGS_STATE,
      SettingsActions.loadSettingsSuccess({ overview: createTestOverview() }),
    );

    for (const late of [
      SettingsActions.changeSettingSuccess({ change, setting: saved }),
      SettingsActions.changeSettingFailure({ change, error: 'invalid' }),
      SettingsActions.changeSettingConflict({ change, current: saved }),
    ]) {
      expect(settingsReducer(other, late)).toBe(other);
    }
  });
});
