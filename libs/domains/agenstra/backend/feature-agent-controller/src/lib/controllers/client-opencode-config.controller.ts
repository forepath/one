import {
  assertNoV1RootKeys,
  assertOverlayRespectsHeredity,
  assertSecretsRespectLocks,
  OpencodeConfigValidationError,
} from '@forepath/agenstra/shared/util-opencode-config';
import {
  ClientUsersRepository,
  ensureWorkspaceManagementAccess,
  getUserFromRequest,
  type RequestWithUser,
  RequireScopes,
  SignedIn,
} from '@forepath/identity/backend';
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  Logger,
  Optional,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';

import {
  OpencodeConfigResponseDto,
  UpsertOpencodeConfigDto,
  OpencodeAgentsListResponseDto,
  OpencodeCommandsListResponseDto,
  OpencodeMcpAuthCallbackDto,
  OpencodeMcpAuthStartResponseDto,
  OpencodeMcpServerStatusDto,
  OpencodeMcpStatusListResponseDto,
} from '../dto/opencode-config.dto';
import { AgenstraNotificationPublisher, type AgentConfigLayer } from '../notifications/agenstra-notification.publisher';
import { ClientsRepository } from '../repositories/clients.repository';
import { ClientAgentOpencodeConfigProxyService } from '../services/client-agent-opencode-config-proxy.service';
import { McpOAuthPendingFlowService } from '../services/mcp-oauth-pending-flow.service';
import { OpencodeConfigSyncTargetsService } from '../services/opencode-config-sync-targets.service';
import { OpencodeConfigService } from '../services/opencode-config.service';
import {
  hasAgentConfigChanges,
  summarizeAgentConfigChange,
  type AgentConfigLayerSnapshot,
} from '../utils/agent-config-change.utils';
import {
  buildMcpOAuthCallbackUrl,
  McpOAuthFlowError,
  readMcpOAuthCallbackSecret,
  resolveMcpOAuthPublicBaseUrl,
} from '../utils/mcp-oauth-callback.util';
import { assertNoCredentialKeysInConfig } from '../utils/opencode-config-credentials.utils';

@SignedIn()
@Controller('clients/:id')
export class ClientOpencodeConfigController {
  private readonly logger = new Logger(ClientOpencodeConfigController.name);

  constructor(
    private readonly opencodeConfigService: OpencodeConfigService,
    private readonly agentProxy: ClientAgentOpencodeConfigProxyService,
    private readonly configSyncTargets: OpencodeConfigSyncTargetsService,
    private readonly clientsRepository: ClientsRepository,
    private readonly clientUsersRepository: ClientUsersRepository,
    private readonly mcpOAuthPendingFlows: McpOAuthPendingFlowService,
    @Optional() private readonly notificationPublisher?: AgenstraNotificationPublisher,
  ) {}

  private notifyLayerUpdated(
    layer: AgentConfigLayer,
    clientId: string,
    agentId: string | null,
    before: AgentConfigLayerSnapshot,
    after: AgentConfigLayerSnapshot,
    secretsPatch: Record<string, string> | null | undefined,
    req?: RequestWithUser,
  ): void {
    const summary = summarizeAgentConfigChange(before, after, secretsPatch);

    if (!hasAgentConfigChanges(summary)) {
      return;
    }

    this.notificationPublisher?.publishAgentConfigUpdated({
      layer,
      clientId,
      agentId,
      ...summary,
      updatedByUserId: getUserFromRequest(req || ({} as RequestWithUser)).userId ?? null,
    });
  }

  @Get('opencode/config')
  @RequireScopes('clients:read')
  async getWorkspace(
    @Param('id', new ParseUUIDPipe({ version: '4' })) clientId: string,
    @Req() req?: RequestWithUser,
  ): Promise<OpencodeConfigResponseDto> {
    await ensureWorkspaceManagementAccess(this.clientsRepository, this.clientUsersRepository, clientId, req);

    return await this.opencodeConfigService.getClient(clientId);
  }

  @Put('opencode/config')
  @RequireScopes('clients:write')
  async putWorkspace(
    @Param('id', new ParseUUIDPipe({ version: '4' })) clientId: string,
    @Body() dto: UpsertOpencodeConfigDto,
    @Req() req?: RequestWithUser,
  ): Promise<OpencodeConfigResponseDto> {
    await ensureWorkspaceManagementAccess(this.clientsRepository, this.clientUsersRepository, clientId, req);

    const before = await this.opencodeConfigService.getClient(clientId);
    const response = await this.opencodeConfigService.putClient(clientId, dto);

    this.notifyLayerUpdated('workspace', clientId, null, before, response, dto.secrets, req);

    void this.configSyncTargets.markAndProcessClient(clientId).catch((error: unknown) => {
      const err = error as { message?: string };

      this.logger.warn(`Cascade OpenCode config sync failed for client ${clientId}: ${err.message ?? 'unknown'}`);
    });

    return response;
  }

  @Get('agents/:agentId/opencode/config')
  @RequireScopes('clients:read')
  async getAgent(
    @Param('id', new ParseUUIDPipe({ version: '4' })) clientId: string,
    @Param('agentId', new ParseUUIDPipe({ version: '4' })) agentId: string,
    @Req() req?: RequestWithUser,
  ): Promise<OpencodeConfigResponseDto> {
    await ensureWorkspaceManagementAccess(this.clientsRepository, this.clientUsersRepository, clientId, req);
    const agentConfig = await this.agentProxy.get(clientId, agentId);
    const layers = await this.opencodeConfigService.getLayerParents(clientId);
    const heredity = this.opencodeConfigService.computeHeredity(layers.global, layers.workspace);
    const agentOverlay = this.opencodeConfigService.composeStoredLayer(agentConfig.config, agentConfig.overrides);
    const effective = this.opencodeConfigService.mergeEffective(
      agentOverlay,
      layers.workspace.overlay,
      layers.global.overlay,
    );
    const sync = await this.configSyncTargets.getSummaryForAgent(agentId);

    return {
      ...agentConfig,
      config: agentConfig.config ?? {},
      overrides: agentConfig.overrides ?? {},
      locks: [],
      effective,
      lockedPaths: heredity.lockedPaths,
      inheritedAdditive: heredity.inheritedAdditive,
      sync,
      unavailableModels: await this.opencodeConfigService.findUnavailableModels(effective),
      platformPolicy: this.opencodeConfigService.resolvePlatformPolicy({
        global: layers.global.overlay,
        workspace: layers.workspace.overlay,
        environment: agentOverlay,
      }),
    };
  }

  @Put('agents/:agentId/opencode/config')
  @RequireScopes('clients:write')
  async putAgent(
    @Param('id', new ParseUUIDPipe({ version: '4' })) clientId: string,
    @Param('agentId', new ParseUUIDPipe({ version: '4' })) agentId: string,
    @Body() dto: UpsertOpencodeConfigDto,
    @Req() req?: RequestWithUser,
  ): Promise<OpencodeConfigResponseDto> {
    await ensureWorkspaceManagementAccess(this.clientsRepository, this.clientUsersRepository, clientId, req);

    if (dto.locks !== undefined && dto.locks !== null && dto.locks.length > 0) {
      throw new BadRequestException('Explicit locks are not supported on the Environment layer');
    }

    assertNoCredentialKeysInConfig(dto.config ?? undefined);
    assertNoCredentialKeysInConfig(dto.overrides ?? undefined);

    const layers = await this.opencodeConfigService.getLayerParents(clientId);
    const heredity = this.opencodeConfigService.computeHeredity(layers.global, layers.workspace);
    const existing = await this.agentProxy.get(clientId, agentId);
    const sanitized = await this.opencodeConfigService.sanitizeUpsertAgainstAllowDeny(dto, {
      parentOverlaysLowToHigh: [layers.workspace.overlay ?? {}, layers.global.overlay ?? {}],
      inheritedAdditive: heredity.inheritedAdditive,
      existingConfig: existing.config,
      existingOverrides: existing.overrides,
    });

    try {
      assertNoV1RootKeys(sanitized.config ?? undefined);
      assertNoV1RootKeys(sanitized.overrides ?? undefined);
      assertOverlayRespectsHeredity(sanitized.config ?? undefined, heredity.lockedPaths, heredity.inheritedAdditive);
      assertOverlayRespectsHeredity(sanitized.overrides ?? undefined, heredity.lockedPaths, heredity.inheritedAdditive);
      assertSecretsRespectLocks(sanitized.secrets ?? undefined, heredity.lockedPaths);
    } catch (error) {
      if (error instanceof OpencodeConfigValidationError) {
        throw new BadRequestException(error.message);
      }

      throw error;
    }

    const agentPayload = { ...sanitized, locks: undefined };
    const agentConfig = await this.agentProxy.put(clientId, agentId, agentPayload);
    const agentOverlay = this.opencodeConfigService.composeStoredLayer(agentConfig.config, agentConfig.overrides);
    const effective = this.opencodeConfigService.mergeEffective(
      agentOverlay,
      layers.workspace.overlay,
      layers.global.overlay,
    );
    const sync = await this.configSyncTargets.markAndProcessAgent(clientId, agentId);

    this.notifyLayerUpdated('environment', clientId, agentId, existing, agentConfig, sanitized.secrets, req);

    return {
      ...agentConfig,
      overrides: agentConfig.overrides ?? {},
      locks: [],
      effective,
      lockedPaths: heredity.lockedPaths,
      inheritedAdditive: heredity.inheritedAdditive,
      sync,
      unavailableModels: await this.opencodeConfigService.findUnavailableModels(effective),
      platformPolicy: this.opencodeConfigService.resolvePlatformPolicy({
        global: layers.global.overlay,
        workspace: layers.workspace.overlay,
        environment: agentOverlay,
      }),
    };
  }

  @Get('agents/:agentId/opencode/config/agents')
  @RequireScopes('clients:read')
  async listAgentAgents(
    @Param('id', new ParseUUIDPipe({ version: '4' })) clientId: string,
    @Param('agentId', new ParseUUIDPipe({ version: '4' })) agentId: string,
    @Req() req?: RequestWithUser,
  ): Promise<OpencodeAgentsListResponseDto> {
    await ensureWorkspaceManagementAccess(this.clientsRepository, this.clientUsersRepository, clientId, req);

    return await this.agentProxy.listAgents(clientId, agentId);
  }

  @Get('agents/:agentId/opencode/config/commands')
  @RequireScopes('clients:read')
  async listAgentCommands(
    @Param('id', new ParseUUIDPipe({ version: '4' })) clientId: string,
    @Param('agentId', new ParseUUIDPipe({ version: '4' })) agentId: string,
    @Req() req?: RequestWithUser,
  ): Promise<OpencodeCommandsListResponseDto> {
    await ensureWorkspaceManagementAccess(this.clientsRepository, this.clientUsersRepository, clientId, req);

    return await this.agentProxy.listCommands(clientId, agentId);
  }

  @Get('agents/:agentId/opencode/mcp')
  @RequireScopes('clients:read')
  async listAgentMcpStatuses(
    @Param('id', new ParseUUIDPipe({ version: '4' })) clientId: string,
    @Param('agentId', new ParseUUIDPipe({ version: '4' })) agentId: string,
    @Req() req?: RequestWithUser,
  ): Promise<OpencodeMcpStatusListResponseDto> {
    await ensureWorkspaceManagementAccess(this.clientsRepository, this.clientUsersRepository, clientId, req);

    return await this.agentProxy.listMcpStatuses(clientId, agentId);
  }

  @Post('agents/:agentId/opencode/mcp/:name/auth')
  @RequireScopes('clients:write')
  async startAgentMcpAuth(
    @Param('id', new ParseUUIDPipe({ version: '4' })) clientId: string,
    @Param('agentId', new ParseUUIDPipe({ version: '4' })) agentId: string,
    @Param('name') name: string,
    @Req() req: Request & RequestWithUser,
  ): Promise<OpencodeMcpAuthStartResponseDto> {
    await ensureWorkspaceManagementAccess(this.clientsRepository, this.clientUsersRepository, clientId, req);
    await this.assertAgentConfigApplied(agentId);

    let publicBaseUrl: string;
    let secret: string;

    try {
      const forwardedProto = req.headers['x-forwarded-proto'];
      const forwardedHost = req.headers['x-forwarded-host'];
      const protocol =
        (typeof forwardedProto === 'string' ? forwardedProto.split(',')[0]?.trim() : undefined) ||
        (req.protocol === 'https' ? 'https' : 'http');
      const host =
        (typeof forwardedHost === 'string' ? forwardedHost.split(',')[0]?.trim() : undefined) || req.headers.host;

      publicBaseUrl = resolveMcpOAuthPublicBaseUrl(process.env, { protocol, host });
      secret = readMcpOAuthCallbackSecret();
    } catch (error) {
      throw new BadRequestException(error instanceof Error ? error.message : 'MCP OAuth callback is not configured');
    }

    const redirectUri = buildMcpOAuthCallbackUrl({
      publicBaseUrl,
      clientId,
      agentId,
      name,
      secret,
    });
    const started = await this.agentProxy.startMcpAuth(clientId, agentId, name, redirectUri);

    // Bind the public callback to this flow (state + RFC 9207 issuer origin); OpenCode only receives the code.
    try {
      await this.mcpOAuthPendingFlows.record({ clientId, agentId, serverName: name }, started);
    } catch (error) {
      if (error instanceof McpOAuthFlowError) {
        throw new BadRequestException(error.message);
      }

      throw error;
    }

    return started;
  }

  @Post('agents/:agentId/opencode/mcp/:name/auth/callback')
  @RequireScopes('clients:write')
  async completeAgentMcpAuth(
    @Param('id', new ParseUUIDPipe({ version: '4' })) clientId: string,
    @Param('agentId', new ParseUUIDPipe({ version: '4' })) agentId: string,
    @Param('name') name: string,
    @Body() dto: OpencodeMcpAuthCallbackDto,
    @Req() req?: RequestWithUser,
  ): Promise<OpencodeMcpServerStatusDto> {
    await ensureWorkspaceManagementAccess(this.clientsRepository, this.clientUsersRepository, clientId, req);
    await this.assertAgentConfigApplied(agentId);

    // Same checks as the public callback: the pasted response must belong to the flow started for this server
    // (state) and come from its authorization server (RFC 9207 iss); one-time use.
    try {
      await this.mcpOAuthPendingFlows.consume(
        { clientId, agentId, serverName: name },
        { state: dto.state, ...(dto.iss !== undefined ? { iss: dto.iss } : {}) },
      );
    } catch (error) {
      if (error instanceof McpOAuthFlowError) {
        throw new BadRequestException(error.message);
      }

      throw error;
    }

    const status = await this.agentProxy.completeMcpAuth(clientId, agentId, name, dto.code.trim());

    this.notifyMcpAuthChanged(clientId, agentId, name, req);

    return status;
  }

  /** MCP OAuth tokens are environment secrets: reported by server name only (`mcp:<name>`), never the token. */
  private notifyMcpAuthChanged(clientId: string, agentId: string, name: string, req?: RequestWithUser): void {
    this.notificationPublisher?.publishAgentConfigUpdated({
      layer: 'environment',
      clientId,
      agentId,
      changedRoots: [],
      securityRootsChanged: [],
      locksChanged: false,
      secretKeysChanged: [`mcp:${name}`],
      updatedByUserId: getUserFromRequest(req || ({} as RequestWithUser)).userId ?? null,
    });
  }

  /**
   * MCP authorization runs against the worker's live OpenCode config: refuse it while a config change for the agent
   * is still being applied (it would run on the previous config, e.g. without the server or its redirect URI).
   */
  private async assertAgentConfigApplied(agentId: string): Promise<void> {
    const sync = await this.configSyncTargets.getSummaryForAgent(agentId);

    if (sync?.syncStatus === 'pending') {
      throw new ConflictException('The environment configuration is being applied. Try again in a moment.');
    }
  }

  @Delete('agents/:agentId/opencode/mcp/:name/auth')
  @RequireScopes('clients:write')
  async removeAgentMcpAuth(
    @Param('id', new ParseUUIDPipe({ version: '4' })) clientId: string,
    @Param('agentId', new ParseUUIDPipe({ version: '4' })) agentId: string,
    @Param('name') name: string,
    @Req() req?: RequestWithUser,
  ): Promise<{ success: true }> {
    await ensureWorkspaceManagementAccess(this.clientsRepository, this.clientUsersRepository, clientId, req);

    const result = await this.agentProxy.removeMcpAuth(clientId, agentId, name);

    this.notifyMcpAuthChanged(clientId, agentId, name, req);

    return result;
  }
}
