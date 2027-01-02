import { ServiceAccess } from '@forepath/shared/backend/util-access';
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post } from '@nestjs/common';

import {
  OpencodeMcpAuthCallbackDto,
  OpencodeMcpAuthStartDto,
  OpencodeMcpAuthStartResponseDto,
  OpencodeMcpServerStatusDto,
  OpencodeMcpStatusListResponseDto,
} from '../dto/agent-opencode-config.dto';
import { OpenCodeMcpService } from '../services/opencode-mcp.service';

/**
 * Live OpenCode MCP status + interactive OAuth for a running Environment (agent).
 * Proxies OpenCode `GET /mcp` and `/mcp/{name}/auth*`.
 */
@ServiceAccess()
@Controller('agents/:id/opencode/mcp')
export class AgentsOpencodeMcpController {
  constructor(private readonly mcp: OpenCodeMcpService) {}

  @Get()
  async listStatuses(
    @Param('id', new ParseUUIDPipe({ version: '4' })) agentId: string,
  ): Promise<OpencodeMcpStatusListResponseDto> {
    return await this.mcp.listMcpStatuses(agentId);
  }

  @Post(':name/auth')
  async startAuth(
    @Param('id', new ParseUUIDPipe({ version: '4' })) agentId: string,
    @Param('name') name: string,
    @Body() dto: OpencodeMcpAuthStartDto,
  ): Promise<OpencodeMcpAuthStartResponseDto> {
    return await this.mcp.startMcpAuth(agentId, name, dto?.redirectUri);
  }

  @Post(':name/auth/callback')
  async completeAuth(
    @Param('id', new ParseUUIDPipe({ version: '4' })) agentId: string,
    @Param('name') name: string,
    @Body() dto: OpencodeMcpAuthCallbackDto,
  ): Promise<OpencodeMcpServerStatusDto> {
    return await this.mcp.completeMcpAuth(agentId, name, dto.code);
  }

  @Delete(':name/auth')
  @HttpCode(HttpStatus.OK)
  async removeAuth(
    @Param('id', new ParseUUIDPipe({ version: '4' })) agentId: string,
    @Param('name') name: string,
  ): Promise<{ success: true }> {
    return await this.mcp.removeMcpAuth(agentId, name);
  }
}
