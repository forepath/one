import { Injectable } from '@nestjs/common';

import { MCP_OAUTH_CALLBACK_TTL_SECONDS } from '../constants/mcp-oauth.constants';
import { McpOAuthPendingFlowsRepository } from '../repositories/mcp-oauth-pending-flows.repository';
import { type McpOAuthCallbackAnswer, McpOAuthFlowError, type McpOAuthFlowTarget } from '../types/mcp-oauth.types';
import {
  hashMcpOAuthState,
  mcpOAuthIssuerMatches,
  resolveMcpOAuthExpectedFlow,
} from '../utils/mcp-oauth-callback.utils';

/**
 * Binds the public MCP OAuth callback to the flow the console started: the callback must echo the flow's `state`
 * (one-time use) and, when the authorization server sends RFC 9207 `iss`, an issuer on the authorization endpoint's
 * origin. OpenCode's callback API only takes the code, so these checks happen here before the code is handed over.
 */
@Injectable()
export class McpOAuthPendingFlowService {
  constructor(private readonly pendingFlows: McpOAuthPendingFlowsRepository) {}

  /** Remember a started flow (replacing an earlier one for the same server); throws McpOAuthFlowError on bad input. */
  async record(
    target: McpOAuthFlowTarget,
    authorization: { authorizationUrl: string; oauthState?: string },
    now: Date = new Date(),
  ): Promise<void> {
    const expected = resolveMcpOAuthExpectedFlow(authorization.authorizationUrl, authorization.oauthState);

    await this.pendingFlows.deleteExpired(now);
    await this.pendingFlows.store(target, {
      stateHash: hashMcpOAuthState(expected.state),
      issuerOrigin: expected.issuerOrigin,
      expiresAt: new Date(now.getTime() + MCP_OAUTH_CALLBACK_TTL_SECONDS * 1000),
    });
  }

  /**
   * Consume the pending flow for a callback. The row is only removed when the echoed `state` matches, so a forged
   * callback cannot cancel the user's flow; a matching row is single-use. Throws McpOAuthFlowError when the
   * callback does not belong to a live flow or `iss` names another issuer.
   */
  async consume(target: McpOAuthFlowTarget, callback: McpOAuthCallbackAnswer, now: Date = new Date()): Promise<void> {
    const state = callback.state?.trim();

    if (!state) {
      throw new McpOAuthFlowError('Missing OAuth state');
    }

    const flow = await this.pendingFlows.take(target, hashMcpOAuthState(state));

    if (!flow) {
      throw new McpOAuthFlowError('Unknown or already used MCP authorization. Start the authorization again.');
    }

    const expiresAt = new Date(flow.expiresAt).getTime();

    if (!Number.isFinite(expiresAt) || expiresAt < now.getTime()) {
      throw new McpOAuthFlowError('The MCP authorization expired. Start the authorization again.');
    }

    // RFC 9207: a present `iss` (even an empty one) must name the expected issuer.
    if (callback.iss !== undefined && !mcpOAuthIssuerMatches(callback.iss.trim(), flow.issuerOrigin)) {
      throw new McpOAuthFlowError('The authorization response came from an unexpected issuer.');
    }
  }
}
