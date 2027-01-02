import { type RequestWithUser, RequireScopes, SignedIn } from '@forepath/identity/backend';
import { Unprotected } from '@forepath/shared/backend/util-versions';
import { Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';

import type { ClientIsolationSummaryDto } from '../dto/client-isolation.dto';
import { IsolationSummariesService } from '../services/isolation-summaries.service';
import { WorkspaceAccessService } from '../services/workspace-access.service';

/** Which isolation levels (standard Docker, gVisor, virtual machines) the computer of a workspace offers. */
@SignedIn()
@Controller('clients/:id/isolation')
export class ClientIsolationController {
  constructor(
    private readonly isolation: IsolationSummariesService,
    private readonly access: WorkspaceAccessService,
  ) {}

  @Get()
  @RequireScopes('clients:read')
  async getIsolation(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Req() req?: RequestWithUser,
  ): Promise<ClientIsolationSummaryDto> {
    await this.access.ensureReadAccess(id, req);

    return await this.isolation.getSummary(id);
  }

  /** Lets the agent manager check its computer again. */
  @Post('probe')
  @Unprotected('Only checks the computer again')
  @HttpCode(HttpStatus.OK)
  @RequireScopes('clients:write')
  async probeIsolation(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Req() req?: RequestWithUser,
  ): Promise<ClientIsolationSummaryDto> {
    await this.access.ensureManagementAccess(id, req);

    return await this.isolation.probe(id);
  }
}
