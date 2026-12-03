import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThan, Repository } from 'typeorm';

import { McpOAuthPendingFlowEntity } from '../entities/mcp-oauth-pending-flow.entity';
import {
  hashMcpOAuthState,
  MCP_OAUTH_CALLBACK_TTL_SECONDS,
  McpOAuthFlowError,
  mcpOAuthIssuerMatches,
  resolveMcpOAuthExpectedFlow,
} from '../utils/mcp-oauth-callback.util';

export interface McpOAuthFlowTarget {
  clientId: string;
  agentId: string;
  serverName: string;
}

/**
 * Binds the public MCP OAuth callback to the flow the console started: the callback must echo the flow's `state`
 * (one-time use) and, when the authorization server sends RFC 9207 `iss`, an issuer on the authorization endpoint's
 * origin. OpenCode's callback API only takes the code, so these checks happen here before the code is handed over.
 */
@Injectable()
export class McpOAuthPendingFlowService {
  constructor(
    @InjectRepository(McpOAuthPendingFlowEntity)
    private readonly pendingFlowsRepository: Repository<McpOAuthPendingFlowEntity>,
  ) {}

  /** Remember a started flow (replacing an earlier one for the same server); throws McpOAuthFlowError on bad input. */
  async record(
    target: McpOAuthFlowTarget,
    authorization: { authorizationUrl: string; oauthState?: string },
    now: Date = new Date(),
  ): Promise<void> {
    const expected = resolveMcpOAuthExpectedFlow(authorization.authorizationUrl, authorization.oauthState);

    await this.pendingFlowsRepository.delete({ expiresAt: LessThan(now) });
    await this.pendingFlowsRepository.upsert(
      {
        clientId: target.clientId,
        agentId: target.agentId,
        serverName: target.serverName,
        stateHash: hashMcpOAuthState(expected.state),
        issuerOrigin: expected.issuerOrigin,
        expiresAt: new Date(now.getTime() + MCP_OAUTH_CALLBACK_TTL_SECONDS * 1000),
      },
      { conflictPaths: ['clientId', 'agentId', 'serverName'] },
    );
  }

  /**
   * Consume the pending flow for a callback. The row is only removed when the echoed `state` matches, so a forged
   * callback cannot cancel the user's flow; a matching row is single-use. Throws McpOAuthFlowError when the
   * callback does not belong to a live flow or `iss` names another issuer.
   */
  async consume(
    target: McpOAuthFlowTarget,
    callback: { state?: string; iss?: string },
    now: Date = new Date(),
  ): Promise<void> {
    const state = callback.state?.trim();

    if (!state) {
      throw new McpOAuthFlowError('Missing OAuth state');
    }

    const result = await this.pendingFlowsRepository
      .createQueryBuilder()
      .delete()
      .from(McpOAuthPendingFlowEntity)
      .where(
        'client_id = :clientId AND agent_id = :agentId AND server_name = :serverName AND state_hash = :stateHash',
        {
          clientId: target.clientId,
          agentId: target.agentId,
          serverName: target.serverName,
          stateHash: hashMcpOAuthState(state),
        },
      )
      .returning(['issuerOrigin', 'expiresAt']) // entity property paths; raw rows carry the column names
      .execute();
    const row = firstReturnedRow(result.raw);

    if (!row) {
      throw new McpOAuthFlowError('Unknown or already used MCP authorization. Start the authorization again.');
    }

    const expiresAt = new Date(row.expires_at).getTime();

    if (!Number.isFinite(expiresAt) || expiresAt < now.getTime()) {
      throw new McpOAuthFlowError('The MCP authorization expired. Start the authorization again.');
    }

    // RFC 9207: a present `iss` (even an empty one) must name the expected issuer.
    if (callback.iss !== undefined && !mcpOAuthIssuerMatches(callback.iss.trim(), row.issuer_origin)) {
      throw new McpOAuthFlowError('The authorization response came from an unexpected issuer.');
    }
  }
}

interface ReturnedPendingFlowRow {
  issuer_origin: string;
  expires_at: Date | string;
}

/**
 * DELETE ... RETURNING rows: the Postgres driver reports `[rows, affectedCount]`, other drivers the plain rows array.
 * Anything that is not a well-formed row counts as no match (fail closed).
 */
function firstReturnedRow(raw: unknown): ReturnedPendingFlowRow | undefined {
  const rows = Array.isArray(raw) && Array.isArray(raw[0]) ? raw[0] : raw;
  const row: unknown = Array.isArray(rows) ? rows[0] : undefined;

  if (
    typeof row !== 'object' ||
    row === null ||
    typeof (row as ReturnedPendingFlowRow).issuer_origin !== 'string' ||
    (row as ReturnedPendingFlowRow).expires_at == null
  ) {
    return undefined;
  }

  return row as ReturnedPendingFlowRow;
}
