import { Public } from '@forepath/identity/backend';
import { Controller, Get, Logger, Optional, Param, ParseUUIDPipe, Query, Res } from '@nestjs/common';
import type { Response } from 'express';

import { AgenstraNotificationPublisher } from '../notifications/agenstra-notification.publisher';
import { ClientAgentOpencodeConfigProxyService } from '../services/client-agent-opencode-config-proxy.service';
import { McpOAuthPendingFlowService } from '../services/mcp-oauth-pending-flow.service';
import {
  McpOAuthFlowError,
  readMcpOAuthCallbackSecret,
  verifyMcpOAuthCallback,
} from '../utils/mcp-oauth-callback.util';

/**
 * Public (no /api prefix) MCP OAuth redirect target for Environment interactive auth.
 * IdP redirects here with ?code=&state=[&iss=]; we verify the HMAC of the callback URL, consume the pending flow the
 * console started (matching `state`, RFC 9207 `iss` origin, single use) and then proxy the code to OpenCode.
 */
@Controller('clients/:clientId/agents/:agentId/opencode/mcp/:name/oauth')
export class McpOAuthCallbackController {
  private readonly logger = new Logger(McpOAuthCallbackController.name);

  constructor(
    private readonly agentProxy: ClientAgentOpencodeConfigProxyService,
    private readonly pendingFlows: McpOAuthPendingFlowService,
    @Optional() private readonly notificationPublisher?: AgenstraNotificationPublisher,
  ) {}

  @Public({
    reason: 'The browser comes back from the sign-in of another provider',
    protectedBy: 'single-use state of the sign-in',
  })
  @Get('callback')
  async callback(
    @Param('clientId', new ParseUUIDPipe({ version: '4' })) clientId: string,
    @Param('agentId', new ParseUUIDPipe({ version: '4' })) agentId: string,
    @Param('name') name: string,
    @Query('code') codeRaw: unknown,
    @Query('state') stateRaw: unknown,
    @Query('iss') issRaw: unknown,
    @Query('error') oauthErrorRaw: unknown,
    @Query('error_description') errorDescriptionRaw: unknown,
    @Query('exp') expRawValue: unknown,
    @Query('sig') sigRaw: unknown,
    @Res() res: Response,
  ): Promise<void> {
    const decodedName = decodeURIComponent(name);
    const rawParams = [codeRaw, stateRaw, issRaw, oauthErrorRaw, errorDescriptionRaw, expRawValue, sigRaw];

    // Query values may arrive as arrays (repeated keys) or objects; only single strings are accepted.
    if (rawParams.some((value) => value !== undefined && typeof value !== 'string')) {
      this.sendHtml(res, 400, false, 'Invalid callback parameters');

      return;
    }

    const [code, state, iss, oauthError, errorDescription, expRaw, sig] = rawParams as Array<string | undefined>;

    if (oauthError) {
      const message = errorDescription || oauthError;

      this.logger.warn(`MCP OAuth error for agent ${agentId}/${decodedName}: ${message}`);
      this.sendHtml(res, 400, false, message);

      return;
    }

    if (!code?.trim() || !sig?.trim() || !expRaw?.trim()) {
      this.sendHtml(res, 400, false, 'Missing authorization code or callback signature');

      return;
    }

    const exp = Number.parseInt(expRaw, 10);

    if (!Number.isFinite(exp)) {
      this.sendHtml(res, 400, false, 'Invalid callback expiry');

      return;
    }

    let secret: string;

    try {
      secret = readMcpOAuthCallbackSecret();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Callback secret not configured';

      this.logger.error(message);
      this.sendHtml(res, 500, false, 'MCP OAuth callback is not configured');

      return;
    }

    const valid = verifyMcpOAuthCallback({ clientId, agentId, name: decodedName, exp }, sig, secret);

    if (!valid) {
      this.sendHtml(res, 403, false, 'Invalid or expired callback signature');

      return;
    }

    try {
      await this.pendingFlows.consume({ clientId, agentId, serverName: decodedName }, { state, iss });
    } catch (error) {
      const message = error instanceof McpOAuthFlowError ? error.message : 'Failed to verify MCP authorization';

      this.logger.warn(`MCP OAuth callback rejected for ${agentId}/${decodedName}: ${message}`);
      this.sendHtml(res, 400, false, message);

      return;
    }

    try {
      await this.agentProxy.completeMcpAuth(clientId, agentId, decodedName, code.trim());
      // MCP OAuth tokens are environment secrets: reported by server name only, never the token.
      this.notificationPublisher?.publishAgentConfigUpdated({
        layer: 'environment',
        clientId,
        agentId,
        changedRoots: [],
        securityRootsChanged: [],
        locksChanged: false,
        secretKeysChanged: [`mcp:${decodedName}`],
        updatedByUserId: null,
      });
      this.sendHtml(res, 200, true, 'MCP authentication completed. You can close this window.');
    } catch (error) {
      const message = (error as { message?: string }).message ?? 'Failed to complete MCP authentication';

      this.logger.warn(`MCP OAuth callback proxy failed for ${agentId}/${decodedName}: ${message}`);
      this.sendHtml(res, 400, false, message);
    }
  }

  private sendHtml(res: Response, status: number, success: boolean, message: string): void {
    const title = success ? 'MCP authentication successful' : 'MCP authentication failed';
    const safeMessage = message.replace(/</g, '&lt;').replace(/>/g, '&gt;');

    res.status(status).type('html').send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${title}</title>
  <style>
    body { font-family: system-ui, sans-serif; margin: 2rem; color: #1a1a1a; }
    .ok { color: #0f5132; }
    .err { color: #842029; }
  </style>
</head>
<body>
  <h1 class="${success ? 'ok' : 'err'}">${title}</h1>
  <p>${safeMessage}</p>
</body>
</html>`);
  }
}
