import { RequireScopes, SignedIn } from '@forepath/identity/backend';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
} from '@nestjs/common';

import type { RequestWithUser } from '../../utils/billing-access.utils';
import { getAuthenticatedUserFromRequest } from '../../utils/billing-access.utils';
import {
  CreateProjectTimeEntryDto,
  UpdateProjectTimeEntryDto,
  type PaginatedProjectTimeEntriesResponseDto,
  type ProjectTimeEntryResponseDto,
} from '../dto/project-time-entry.dto';
import { ProjectTimeEntriesService } from '../services/project-time-entries.service';

@SignedIn()
@Controller('projects/:projectId/time-entries')
export class ProjectTimeEntriesController {
  constructor(private readonly timeEntriesService: ProjectTimeEntriesService) {}

  @RequireScopes('time_entries:read')
  @Get()
  async list(
    @Param('projectId', new ParseUUIDPipe({ version: '4' })) projectId: string,
    @Req() req: RequestWithUser,
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
    @Query('offset', new ParseIntPipe({ optional: true })) offset?: number,
    @Query('ticketId', new ParseUUIDPipe({ version: '4', optional: true })) ticketId?: string,
    @Query('search') search?: string,
  ): Promise<PaginatedProjectTimeEntriesResponseDto> {
    return await this.timeEntriesService.list(
      projectId,
      limit ?? 10,
      offset ?? 0,
      getAuthenticatedUserFromRequest(req),
      ticketId,
      search,
    );
  }

  @RequireScopes('time_entries:admin')
  @Post()
  async create(
    @Param('projectId', new ParseUUIDPipe({ version: '4' })) projectId: string,
    @Body() dto: CreateProjectTimeEntryDto,
    @Req() req: RequestWithUser,
  ): Promise<ProjectTimeEntryResponseDto> {
    return await this.timeEntriesService.create(projectId, dto, req);
  }

  @RequireScopes('time_entries:admin')
  @Post(':id')
  async update(
    @Param('projectId', new ParseUUIDPipe({ version: '4' })) projectId: string,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: UpdateProjectTimeEntryDto,
    @Req() req: RequestWithUser,
  ): Promise<ProjectTimeEntryResponseDto> {
    return await this.timeEntriesService.update(projectId, id, dto, req);
  }

  @RequireScopes('time_entries:admin')
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async delete(
    @Param('projectId', new ParseUUIDPipe({ version: '4' })) projectId: string,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Req() req: RequestWithUser,
  ): Promise<void> {
    await this.timeEntriesService.delete(projectId, id, req);
  }
}
