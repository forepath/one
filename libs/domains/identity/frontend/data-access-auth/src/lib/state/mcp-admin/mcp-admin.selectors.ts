import { createFeatureSelector } from '@ngrx/store';

import type { McpAdminState } from './mcp-admin.reducer';

export const selectMcpAdminState = createFeatureSelector<McpAdminState>('mcpAdmin');
