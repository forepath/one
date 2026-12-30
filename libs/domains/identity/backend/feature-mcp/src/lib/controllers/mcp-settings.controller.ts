import {
  getUserFromRequest,
  IDENTITY_NOTIFICATION_PUBLISHER,
  type IIdentityNotificationPublisher,
  MCP_ACCESS_SCOPE,
  RequireInteractiveSession,
  UserRole,
  UsersRoles,
} from '@forepath/identity/backend';
import { getTenantIdOrDefault } from '@forepath/shared/backend/util-http-context';
import { Body, Controller, Get, Inject, Optional, Put, Query, Req } from '@nestjs/common';
import type { Request } from 'express';

import { MCP_MODULE_OPTIONS } from '../constants/mcp.constants';
import {
  ListMcpActivityQueryDto,
  McpActivityListDto,
  McpOperationListItemDto,
  McpSettingsResponseDto,
  UpdateMcpSettingsDto,
} from '../dto/mcp-settings.dto';
import type { McpModuleOptions } from '../mcp-module.options';
import { McpActivityService } from '../services/mcp-activity.service';
import { McpCatalogService } from '../services/mcp-catalog.service';
import { getMcpUnavailableReason, type McpPolicy, McpPolicyService } from '../services/mcp-policy.service';

/**
 * Administration of the MCP server. Administrators signed in to the console only: a token must never be able to widen
 * what tokens may do.
 */
@Controller('mcp-settings')
@RequireInteractiveSession()
@UsersRoles(UserRole.ADMIN)
export class McpSettingsController {
  constructor(
    private readonly policies: McpPolicyService,
    private readonly catalog: McpCatalogService,
    private readonly activity: McpActivityService,
    @Inject(MCP_MODULE_OPTIONS) private readonly options: McpModuleOptions,
    @Optional()
    @Inject(IDENTITY_NOTIFICATION_PUBLISHER)
    private readonly publisher: IIdentityNotificationPublisher | null,
  ) {}

  @Get()
  async getSettings(): Promise<McpSettingsResponseDto> {
    return this.toResponse(await this.policies.getPolicy());
  }

  @Put()
  async updateSettings(@Body() dto: UpdateMcpSettingsDto, @Req() req: Request): Promise<McpSettingsResponseDto> {
    const userId = getUserFromRequest(req as never).userId ?? null;
    const { policy, changedFields } = await this.policies.update(dto, userId);

    if (changedFields.length > 0) {
      this.publisher?.publishMcpSettingsUpdated?.({
        enabled: policy.enabled,
        allowRead: policy.allowRead,
        allowWrite: policy.allowWrite,
        allowDelete: policy.allowDelete,
        changedFields,
        updatedByUserId: userId,
      });
    }

    return this.toResponse(policy);
  }

  /** Every operation of the installation, for the access settings. */
  @Get('operations')
  listOperations(): McpOperationListItemDto[] {
    return this.catalog
      .list()
      .map(({ id, type, access, area, summary, scopes }) => ({ id, type, access, area, summary, scopes }));
  }

  @Get('activity')
  async listActivity(@Query() query: ListMcpActivityQueryDto): Promise<McpActivityListDto> {
    return await this.activity.list(query);
  }

  private toResponse(policy: McpPolicy): McpSettingsResponseDto {
    return {
      enabled: policy.enabled,
      unavailableReason: getMcpUnavailableReason(),
      allowRead: policy.allowRead,
      allowWrite: policy.allowWrite,
      allowDelete: policy.allowDelete,
      disabledAreas: policy.disabledAreas,
      disabledOperations: policy.disabledOperations,
      endpointPath: this.options.tenantPath ? `/mcp/${getTenantIdOrDefault()}` : '/mcp',
      requiredScope: MCP_ACCESS_SCOPE,
      updatedAt: policy.updatedAt?.toISOString() ?? null,
    };
  }
}
