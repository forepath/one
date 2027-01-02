import { ServiceAccess } from '@forepath/shared/backend/util-access';
import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';

import {
  AgentOpencodeConfigResponseDto,
  OpencodeAgentsListResponseDto,
  OpencodeCommandsListResponseDto,
  SyncAgentOpencodeConfigDto,
  UpsertAgentOpencodeConfigDto,
} from '../dto/agent-opencode-config.dto';
import { OpenCodeCatalogService } from '../services/opencode-catalog.service';
import { OpenCodeConfigSyncService } from '../services/opencode-config-sync.service';
import { OpenCodeConfigurationService } from '../services/opencode-configuration.service';

@ServiceAccess()
@Controller('agents/:id/opencode/config')
export class AgentsOpencodeConfigController {
  constructor(
    private readonly configuration: OpenCodeConfigurationService,
    private readonly syncService: OpenCodeConfigSyncService,
    private readonly catalog: OpenCodeCatalogService,
  ) {}

  @Get()
  async get(
    @Param('id', new ParseUUIDPipe({ version: '4' })) agentId: string,
  ): Promise<AgentOpencodeConfigResponseDto> {
    return await this.configuration.get(agentId);
  }

  @Put()
  async put(
    @Param('id', new ParseUUIDPipe({ version: '4' })) agentId: string,
    @Body() dto: UpsertAgentOpencodeConfigDto,
  ): Promise<AgentOpencodeConfigResponseDto> {
    return await this.configuration.put(agentId, dto);
  }

  @Post('sync')
  async sync(
    @Param('id', new ParseUUIDPipe({ version: '4' })) agentId: string,
    @Body() dto: SyncAgentOpencodeConfigDto,
  ): Promise<{ ok: boolean; defer?: boolean; error?: string }> {
    return await this.syncService.syncEffective(agentId, dto.config, dto.secrets ?? {}, dto.platformPolicy);
  }

  @Get('agents')
  async listAgents(
    @Param('id', new ParseUUIDPipe({ version: '4' })) agentId: string,
  ): Promise<OpencodeAgentsListResponseDto> {
    return await this.catalog.listAgents(agentId);
  }

  @Get('commands')
  async listCommands(
    @Param('id', new ParseUUIDPipe({ version: '4' })) agentId: string,
  ): Promise<OpencodeCommandsListResponseDto> {
    return await this.catalog.listCommands(agentId);
  }
}
