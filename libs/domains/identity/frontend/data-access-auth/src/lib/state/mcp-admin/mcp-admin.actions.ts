import { createAction, props } from '@ngrx/store';

import type {
  McpActivityList,
  McpActivityQuery,
  McpOperation,
  McpSettings,
  UpdateMcpSettings,
} from '../../types/mcp.types';

export const loadMcpSettings = createAction('[MCP Admin] Load Settings');
export const loadMcpSettingsSuccess = createAction(
  '[MCP Admin] Load Settings Success',
  props<{ settings: McpSettings }>(),
);
export const loadMcpSettingsFailure = createAction('[MCP Admin] Load Settings Failure', props<{ error: string }>());

export const updateMcpSettings = createAction('[MCP Admin] Update Settings', props<{ changes: UpdateMcpSettings }>());
export const updateMcpSettingsSuccess = createAction(
  '[MCP Admin] Update Settings Success',
  props<{ settings: McpSettings }>(),
);
export const updateMcpSettingsFailure = createAction('[MCP Admin] Update Settings Failure', props<{ error: string }>());

export const loadMcpOperations = createAction('[MCP Admin] Load Operations');
export const loadMcpOperationsSuccess = createAction(
  '[MCP Admin] Load Operations Success',
  props<{ operations: McpOperation[] }>(),
);
export const loadMcpOperationsFailure = createAction('[MCP Admin] Load Operations Failure', props<{ error: string }>());

export const loadMcpActivity = createAction('[MCP Admin] Load Activity', props<{ query: McpActivityQuery }>());
export const loadMcpActivitySuccess = createAction(
  '[MCP Admin] Load Activity Success',
  props<{ activity: McpActivityList }>(),
);
export const loadMcpActivityFailure = createAction('[MCP Admin] Load Activity Failure', props<{ error: string }>());
