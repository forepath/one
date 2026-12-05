/**
 * MCP OAuth callback (served outside the `api` prefix, see `getMcpOAuthCallbackGlobalPrefixExcludes`): renders a small
 * HTML page, so it gets the HTML Content-Security-Policy instead of the API's `default-src 'none'`.
 */
export const MCP_OAUTH_CALLBACK_HTML_PATH_PATTERN =
  /^\/clients\/[^/]+\/agents\/[^/]+\/opencode\/mcp\/[^/]+\/oauth\/callback\/?$/;
