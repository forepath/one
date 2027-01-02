import type { McpOAuthPendingFlow } from '../types/mcp-oauth.types';

/**
 * Row of `DELETE … RETURNING`: the driver of Postgres answers `[rows, affectedCount]`, others the plain rows. Anything
 * that is not a complete row counts as no match.
 */
export function firstReturnedFlow(raw: unknown): McpOAuthPendingFlow | null {
  const rows = Array.isArray(raw) && Array.isArray(raw[0]) ? raw[0] : raw;
  const row = (Array.isArray(rows) ? rows[0] : undefined) as
    | { issuer_origin?: unknown; expires_at?: Date | string | null }
    | null
    | undefined;

  if (typeof row !== 'object' || row === null || typeof row.issuer_origin !== 'string' || row.expires_at == null) {
    return null;
  }

  return { issuerOrigin: row.issuer_origin, expiresAt: row.expires_at };
}
