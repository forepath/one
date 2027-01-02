import { CONFIGURATION_NOTICES, type ConfigurationNoticesApi } from '@forepath/agenstra/backend/util-contributor-host';
import { BadRequestException, ConflictException, Inject, Injectable, Logger } from '@nestjs/common';

import { OPENCODE_SETTINGS } from '../constants/opencode.settings';
import type {
  OpencodeMcpAuthCallbackDto,
  OpencodeMcpAuthStartResponseDto,
  OpencodeMcpServerStatusDto,
} from '../dto/opencode-config.dto';
import {
  type McpOAuthCallbackAnswer,
  type McpOAuthCallbackQuery,
  type McpOAuthCallbackResult,
  McpOAuthFlowError,
  type McpOAuthFlowTarget,
  type McpOAuthStartRequest,
} from '../types/mcp-oauth.types';
import {
  buildMcpOAuthCallbackUrl,
  readRequestOrigin,
  requireMcpOAuthCallbackSecret,
  resolveMcpOAuthPublicBaseUrl,
  verifyMcpOAuthCallback,
} from '../utils/mcp-oauth-callback.utils';

import { McpOAuthPendingFlowService } from './mcp-oauth-pending-flow.service';
import { OpencodeConfigSyncTargetsService } from './opencode-config-sync-targets.service';
import { OpencodeManagerClientService } from './opencode-manager-client.service';

/** Sign-in of an environment to MCP servers. OpenCode only takes the code, so the answer is checked here before. */
@Injectable()
export class McpSignInService {
  private readonly logger = new Logger(McpSignInService.name);

  constructor(
    private readonly managerClient: OpencodeManagerClientService,
    private readonly configSyncTargets: OpencodeConfigSyncTargetsService,
    private readonly pendingFlows: McpOAuthPendingFlowService,
    @Inject(CONFIGURATION_NOTICES) private readonly notices: ConfigurationNoticesApi,
  ) {}

  async start(target: McpOAuthFlowTarget, request: McpOAuthStartRequest): Promise<OpencodeMcpAuthStartResponseDto> {
    const { clientId, agentId, serverName } = target;

    await this.assertConfigApplied(agentId);

    const started = await this.managerClient.startMcpAuth(
      clientId,
      agentId,
      serverName,
      this.buildRedirectUri(target, request),
    );

    await this.withReadableErrors(() => this.pendingFlows.record(target, started));

    return started;
  }

  /** With the answer that the user has pasted, because the browser could not reach the controller. */
  async completeWithPastedAnswer(
    target: McpOAuthFlowTarget,
    { code, state, iss }: OpencodeMcpAuthCallbackDto,
    userId: string | undefined,
  ): Promise<OpencodeMcpServerStatusDto> {
    await this.assertConfigApplied(target.agentId);

    const answer: McpOAuthCallbackAnswer = { state, ...(iss !== undefined ? { iss } : {}) };

    await this.withReadableErrors(() => this.pendingFlows.consume(target, answer));

    const { clientId, agentId, serverName } = target;
    const status = await this.managerClient.completeMcpAuth(clientId, agentId, serverName, code.trim());

    this.announceChange(target, userId);

    return status;
  }

  /** With the answer in the address of the browser. Nobody is signed in there, so the signature decides. */
  async completeFromBrowser(target: McpOAuthFlowTarget, query: McpOAuthCallbackQuery): Promise<McpOAuthCallbackResult> {
    const { clientId, agentId, serverName } = target;

    if (query.error) {
      const message = query.errorDescription || query.error;

      this.logger.warn(`MCP OAuth error for agent ${agentId}/${serverName}: ${message}`);

      return this.failure(400, message);
    }

    const code = query.code?.trim();

    if (!code) {
      return this.failure(400, 'Missing authorization code or callback signature');
    }

    const refused = this.findSignatureProblem(target, query);

    if (refused) {
      return refused;
    }

    try {
      await this.pendingFlows.consume(target, { state: query.state, iss: query.iss });
    } catch (error) {
      const message = error instanceof McpOAuthFlowError ? error.message : 'Failed to verify MCP authorization';

      this.logger.warn(`MCP OAuth callback rejected for ${agentId}/${serverName}: ${message}`);

      return this.failure(400, message);
    }

    try {
      await this.managerClient.completeMcpAuth(clientId, agentId, serverName, code);
      this.announceChange(target, undefined);

      return {
        status: 200,
        success: true,
        message: 'MCP authentication completed. You can close this window.',
      };
    } catch (error) {
      const message = (error as { message?: string }).message ?? 'Failed to complete MCP authentication';

      this.logger.warn(`MCP OAuth callback proxy failed for ${agentId}/${serverName}: ${message}`);

      return this.failure(400, message);
    }
  }

  async remove(target: McpOAuthFlowTarget, userId: string | undefined): Promise<{ success: true }> {
    const result = await this.managerClient.removeMcpAuth(target.clientId, target.agentId, target.serverName);

    this.announceChange(target, userId);

    return result;
  }

  private buildRedirectUri(
    { clientId, agentId, serverName }: McpOAuthFlowTarget,
    request: McpOAuthStartRequest,
  ): string {
    let publicBaseUrl: string;
    let secret: string;

    try {
      publicBaseUrl = resolveMcpOAuthPublicBaseUrl(
        OPENCODE_SETTINGS.values.mcpOAuthPublicBaseUrl,
        readRequestOrigin(request),
      );
      secret = requireMcpOAuthCallbackSecret(OPENCODE_SETTINGS.values.mcpOAuthCallbackSecret);
    } catch (error) {
      throw new BadRequestException(error instanceof Error ? error.message : 'MCP OAuth callback is not configured');
    }

    return buildMcpOAuthCallbackUrl({ publicBaseUrl, clientId, agentId, name: serverName, secret });
  }

  private findSignatureProblem(
    { clientId, agentId, serverName }: McpOAuthFlowTarget,
    query: McpOAuthCallbackQuery,
  ): McpOAuthCallbackResult | null {
    if (!query.sig?.trim() || !query.exp?.trim()) {
      return this.failure(400, 'Missing authorization code or callback signature');
    }

    const exp = Number.parseInt(query.exp, 10);

    if (!Number.isFinite(exp)) {
      return this.failure(400, 'Invalid callback expiry');
    }

    let secret: string;

    try {
      secret = requireMcpOAuthCallbackSecret(OPENCODE_SETTINGS.values.mcpOAuthCallbackSecret);
    } catch (error) {
      this.logger.error(error instanceof Error ? error.message : 'Callback secret not configured');

      return this.failure(500, 'MCP OAuth callback is not configured');
    }

    return verifyMcpOAuthCallback({ clientId, agentId, name: serverName, exp }, query.sig, secret)
      ? null
      : this.failure(403, 'Invalid or expired callback signature');
  }

  private failure(status: number, message: string): McpOAuthCallbackResult {
    return { status, success: false, message };
  }

  /**
   * The sign-in uses the configuration that OpenCode has right now. While a change is on its way, the server or its
   * address could still be missing there.
   */
  private async assertConfigApplied(agentId: string): Promise<void> {
    const sync = await this.configSyncTargets.getSummaryForAgent(agentId);

    if (sync?.syncStatus === 'pending') {
      throw new ConflictException('The environment configuration is being applied. Try again in a moment.');
    }
  }

  private async withReadableErrors(check: () => Promise<void>): Promise<void> {
    try {
      await check();
    } catch (error) {
      if (error instanceof McpOAuthFlowError) {
        throw new BadRequestException(error.message);
      }

      throw error;
    }
  }

  /** The tokens are secrets of the environment, so only the name of the server is announced. */
  private announceChange({ clientId, agentId, serverName }: McpOAuthFlowTarget, userId: string | undefined): void {
    this.notices.publishAgentConfigUpdated({
      layer: 'environment',
      clientId,
      agentId,
      changedRoots: [],
      securityRootsChanged: [],
      locksChanged: false,
      secretKeysChanged: [`mcp:${serverName}`],
      updatedByUserId: userId ?? null,
    });
  }
}
