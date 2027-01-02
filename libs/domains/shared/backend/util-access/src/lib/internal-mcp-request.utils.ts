import type { Duplex } from 'node:stream';

/**
 * Marks connections the MCP server opens to its own API in memory. A module-private symbol on the server side of the
 * connection: requests from the network can never carry it.
 */
const INTERNAL_MCP_CALLER = Symbol('identity.internal_mcp_caller');
const INTERNAL_MCP_BLOCKED_AREAS = Symbol('identity.internal_mcp_blocked_areas');

/**
 * Mark an in-memory connection as opened by the MCP server on behalf of the given user. `blockedAreas`: scope
 * resources (`invoices`) administrators switched off for MCP.
 */
export function markInternalMcpConnection(
  connection: Duplex,
  userId: string,
  blockedAreas: readonly string[] = [],
): void {
  Object.assign(connection, { [INTERNAL_MCP_CALLER]: userId, [INTERNAL_MCP_BLOCKED_AREAS]: blockedAreas });
}

/**
 * Areas administrators switched off for MCP; empty for every request from the network. The MCP server refuses their
 * operations itself: only routes that return records of several areas have to leave them out.
 */
export function getInternalMcpBlockedAreas(request: { socket?: unknown } | undefined): readonly string[] {
  return (
    (request?.socket as { [INTERNAL_MCP_BLOCKED_AREAS]?: readonly string[] } | undefined)?.[
      INTERNAL_MCP_BLOCKED_AREAS
    ] ?? []
  );
}

/** Id of the user an in-memory MCP call runs for; `undefined` for every request from the network. */
export function getInternalMcpUserId(request: { socket?: unknown } | undefined): string | undefined {
  return (request?.socket as { [INTERNAL_MCP_CALLER]?: string } | undefined)?.[INTERNAL_MCP_CALLER];
}

const EXCHANGED_PAT_USER = Symbol('identity.exchanged_pat_user');

/** Remember whose raw personal access token a request was verified with. */
export function markExchangedPat(request: object, userId: string): void {
  (request as { [EXCHANGED_PAT_USER]?: string })[EXCHANGED_PAT_USER] = userId;
}

/** Owner of the verified raw personal access token; available before the guards run, so rate limits can use it. */
export function getExchangedPatUserId(request: object): string | undefined {
  return (request as { [EXCHANGED_PAT_USER]?: string })[EXCHANGED_PAT_USER];
}
