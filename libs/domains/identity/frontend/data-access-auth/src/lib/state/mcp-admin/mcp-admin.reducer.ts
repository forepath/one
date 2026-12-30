import { createReducer, on } from '@ngrx/store';

import type { McpActivityList, McpOperation, McpSettings } from '../../types/mcp.types';

import {
  loadMcpActivity,
  loadMcpActivityFailure,
  loadMcpActivitySuccess,
  loadMcpOperations,
  loadMcpOperationsFailure,
  loadMcpOperationsSuccess,
  loadMcpSettings,
  loadMcpSettingsFailure,
  loadMcpSettingsSuccess,
  updateMcpSettings,
  updateMcpSettingsFailure,
  updateMcpSettingsSuccess,
} from './mcp-admin.actions';

export interface McpAdminState {
  settings: McpSettings | null;
  operations: McpOperation[];
  activity: McpActivityList;
  settingsLoading: boolean;
  operationsLoading: boolean;
  activityLoading: boolean;
  saving: boolean;
  settingsError: string | null;
  operationsError: string | null;
  activityError: string | null;
}

export const initialMcpAdminState: McpAdminState = {
  settings: null,
  operations: [],
  activity: { items: [], total: 0 },
  settingsLoading: false,
  operationsLoading: false,
  activityLoading: false,
  saving: false,
  settingsError: null,
  operationsError: null,
  activityError: null,
};

export const mcpAdminReducer = createReducer(
  initialMcpAdminState,
  on(loadMcpSettings, (state): McpAdminState => ({ ...state, settingsLoading: true, settingsError: null })),
  on(loadMcpSettingsSuccess, (state, { settings }): McpAdminState => ({ ...state, settings, settingsLoading: false })),
  on(
    loadMcpSettingsFailure,
    (state, { error }): McpAdminState => ({ ...state, settingsLoading: false, settingsError: error }),
  ),
  on(updateMcpSettings, (state): McpAdminState => ({ ...state, saving: true })),
  on(updateMcpSettingsSuccess, (state, { settings }): McpAdminState => ({ ...state, settings, saving: false })),
  on(updateMcpSettingsFailure, (state): McpAdminState => ({ ...state, saving: false })),
  on(loadMcpOperations, (state): McpAdminState => ({ ...state, operationsLoading: true, operationsError: null })),
  on(
    loadMcpOperationsSuccess,
    (state, { operations }): McpAdminState => ({ ...state, operations, operationsLoading: false }),
  ),
  on(
    loadMcpOperationsFailure,
    (state, { error }): McpAdminState => ({ ...state, operationsLoading: false, operationsError: error }),
  ),
  on(loadMcpActivity, (state): McpAdminState => ({ ...state, activityLoading: true, activityError: null })),
  on(loadMcpActivitySuccess, (state, { activity }): McpAdminState => ({ ...state, activity, activityLoading: false })),
  on(
    loadMcpActivityFailure,
    (state, { error }): McpAdminState => ({ ...state, activityLoading: false, activityError: error }),
  ),
);
