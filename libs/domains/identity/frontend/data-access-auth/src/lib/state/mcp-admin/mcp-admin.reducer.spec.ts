import type { McpSettings } from '../../types/mcp.types';

import {
  loadMcpActivity,
  loadMcpActivitySuccess,
  loadMcpOperationsFailure,
  loadMcpSettings,
  loadMcpSettingsSuccess,
  updateMcpSettings,
  updateMcpSettingsFailure,
  updateMcpSettingsSuccess,
} from './mcp-admin.actions';
import { initialMcpAdminState, mcpAdminReducer } from './mcp-admin.reducer';

describe('mcpAdminReducer', () => {
  const settings = { enabled: true } as McpSettings;

  it('loads and updates the settings', () => {
    let state = mcpAdminReducer(initialMcpAdminState, loadMcpSettings());

    expect(state.settingsLoading).toBe(true);
    state = mcpAdminReducer(state, loadMcpSettingsSuccess({ settings }));
    expect(state).toMatchObject({ settings, settingsLoading: false });

    state = mcpAdminReducer(state, updateMcpSettings({ changes: { enabled: false } }));
    expect(state.saving).toBe(true);
    state = mcpAdminReducer(state, updateMcpSettingsSuccess({ settings: { ...settings, enabled: false } }));
    expect(state).toMatchObject({ settings: { enabled: false }, saving: false });
  });

  it('keeps the settings when saving fails', () => {
    const state = mcpAdminReducer(
      { ...initialMcpAdminState, settings, saving: true },
      updateMcpSettingsFailure({ error: 'x' }),
    );

    expect(state).toMatchObject({ settings, saving: false });
  });

  it('tracks each list on its own', () => {
    let state = mcpAdminReducer(initialMcpAdminState, loadMcpActivity({ query: { limit: 25, offset: 0 } }));

    state = mcpAdminReducer(state, loadMcpOperationsFailure({ error: 'no' }));
    expect(state).toMatchObject({ activityLoading: true, activityError: null, operationsError: 'no' });
    state = mcpAdminReducer(state, loadMcpActivitySuccess({ activity: { items: [], total: 3 } }));
    expect(state).toMatchObject({ activityLoading: false, activity: { total: 3 } });
  });
});
