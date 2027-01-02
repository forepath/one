/** Lifetime of a signed callback URL and of the pending flow it belongs to. */
export const MCP_OAUTH_CALLBACK_TTL_SECONDS = 10 * 60;

/** Longer values of an OAuth `state` are refused. Only a hash of it is stored. */
export const MAX_OAUTH_STATE_LENGTH = 2048;

/** The browser comes back here from the sign-in, so the address is outside of `/api`. */
export const MCP_OAUTH_CALLBACK_ROUTE = 'clients/:clientId/agents/:agentId/opencode/mcp/:name/oauth';
export const MCP_OAUTH_CALLBACK_PAGE = `${MCP_OAUTH_CALLBACK_ROUTE}/callback`;
