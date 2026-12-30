export type McpAccess = 'read' | 'write' | 'delete';
export type McpActivityOutcome = 'success' | 'failed' | 'denied';

export interface McpSettings {
  enabled: boolean;
  /** Set when the MCP server cannot be used whatever the settings say. */
  unavailableReason: 'authentication_method' | 'operator' | null;
  allowRead: boolean;
  allowWrite: boolean;
  allowDelete: boolean;
  disabledAreas: string[];
  disabledOperations: string[];
  /** Path of the endpoint below the API address. */
  endpointPath: string;
  requiredScope: string;
  updatedAt: string | null;
}

export type UpdateMcpSettings = Partial<
  Pick<McpSettings, 'enabled' | 'allowRead' | 'allowWrite' | 'allowDelete' | 'disabledAreas' | 'disabledOperations'>
>;

export interface McpOperation {
  id: string;
  type: 'request' | 'action' | 'event';
  access: McpAccess;
  area: string;
  summary: string;
  scopes: string[];
}

export interface McpActivityItem {
  id: string;
  userId: string;
  userEmail: string | null;
  tokenId: string;
  tokenName: string | null;
  operation: string;
  access: McpAccess;
  area: string;
  outcome: McpActivityOutcome;
  statusCode: number | null;
  durationMs: number;
  createdAt: string;
}

export interface McpActivityList {
  items: McpActivityItem[];
  total: number;
}

export interface McpActivityQuery {
  limit: number;
  offset: number;
  search?: string;
  outcome?: McpActivityOutcome;
}
