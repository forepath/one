import { createTestOverview } from '../../testing/settings.testing';

import { INITIAL_SETTINGS_STATE, SETTINGS_STATE, type SettingsState } from './settings.reducer';
import {
  selectConflict,
  selectDrafts,
  selectIsLoading,
  selectOverview,
  selectPendingKeys,
  selectSettingErrors,
  selectSettingsError,
  selectTarget,
} from './settings.selectors';

describe('selectors of the settings', () => {
  it('read the state', () => {
    const state: SettingsState = {
      ...INITIAL_SETTINGS_STATE,
      overview: createTestOverview(),
      target: { level: 'global' },
      isLoading: true,
      error: 'offline',
      drafts: { A: { value: 'a', version: '0' } },
      pendingKeys: ['A'],
      settingErrors: { A: 'invalid' },
    };
    const root = { [SETTINGS_STATE]: state };

    expect({
      overview: selectOverview(root),
      target: selectTarget(root),
      isLoading: selectIsLoading(root),
      error: selectSettingsError(root),
      drafts: selectDrafts(root),
      pendingKeys: selectPendingKeys(root),
      settingErrors: selectSettingErrors(root),
      conflict: selectConflict(root),
    }).toEqual(state);
  });
});
