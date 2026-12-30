/**
 * Remote MCP endpoint of the product APIs: `/api/mcp`, or `/api/mcp/{tenant}` for clients that cannot send an
 * `X-Tenant` header. Anchored: nothing below these two paths is part of the endpoint.
 */
export const MCP_REQUEST_PATH_PATTERN = /^\/api\/mcp(?:\/([A-Za-z0-9][A-Za-z0-9_-]{0,63}))?\/?$/;

/** Whether the request path (with global prefix, query allowed) is the MCP endpoint. */
export function isMcpRequestPath(urlPath: string): boolean {
  return MCP_REQUEST_PATH_PATTERN.test(urlPath.split('?')[0] ?? '');
}

/** Tenant segment of the MCP endpoint path; `undefined` on other paths and without a tenant segment. */
export function readMcpPathTenantId(urlPath: string): string | undefined {
  return MCP_REQUEST_PATH_PATTERN.exec(urlPath.split('?')[0] ?? '')?.[1];
}
