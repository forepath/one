import { RequireScopes, UserRole, UsersRoles } from '@forepath/identity/backend';
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Optional,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { StreamableFile } from '@nestjs/common';
import type { Response } from 'express';

import { SpoolPrintoutService } from '../../spooler/spool-printout.service';
import { mapSpoolJob, type SpoolJobResponseDto } from '../../spooler/spooler.dto';
import type { RequestWithUser } from '../../utils/billing-access.utils';
import { canSeeInternalCosts, getUserFromRequest } from '../../utils/billing-access.utils';
// Request DTOs are value imports: with `import type` the emitted param metadata is `Object` and the global
// ValidationPipe silently skips validation (e.g. `amountNet`, `priceLimitNet`).
import {
  ProjectStatisticsQueryDto,
  ProjectsStatisticsQueryDto,
  type ProjectStatisticsResponseDto,
  type ProjectsStatisticsResponseDto,
} from '../dto/project-statistics.dto';
import {
  BillProjectTimeDto,
  CreateAdminProjectDto,
  ProjectEffortReportRequestDto,
  UpdateAdminProjectDto,
  type BillProjectTimeResponseDto,
  type PaginatedAdminProjectsResponseDto,
  type ProjectResponseDto,
  type ProjectSummaryResponseDto,
  type ProjectUnbilledTimeBoundsDto,
} from '../dto/project.dto';
import { ProjectStatisticsService } from '../services/project-statistics.service';
import { ProjectsAdminService } from '../services/projects-admin.service';

@Controller('admin/billing/projects')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
export class AdminProjectsController {
  constructor(
    private readonly projectsAdminService: ProjectsAdminService,
    @Optional() private readonly printouts?: SpoolPrintoutService,
    @Optional() private readonly statistics?: ProjectStatisticsService,
  ) {}

  /**
   * Statistics over all projects (hours, revenue, unbilled value; internal cost and margin for admins only). Declared
   * before `:id` so the path is not taken for a project id.
   */
  @RequireScopes('projects:admin')
  @Get('statistics')
  async allStatistics(
    @Query() query: ProjectsStatisticsQueryDto,
    @Req() req: RequestWithUser,
  ): Promise<ProjectsStatisticsResponseDto> {
    return await this.requireStatistics().forAll(query, canSeeInternalCosts(getUserFromRequest(req)));
  }

  /** Statistics of one project (internal cost, margin and per-employee cost for admins only). */
  @RequireScopes('projects:admin')
  @Get(':id/statistics')
  async projectStatistics(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Query() query: ProjectStatisticsQueryDto,
    @Req() req: RequestWithUser,
  ): Promise<ProjectStatisticsResponseDto> {
    return await this.requireStatistics().forProject(id, query, canSeeInternalCosts(getUserFromRequest(req)));
  }

  @RequireScopes('projects:admin')
  @Get()
  async list(
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
    @Query('offset', new ParseIntPipe({ optional: true })) offset?: number,
    @Query('search') search?: string,
    @Query('userId', new ParseUUIDPipe({ version: '4', optional: true })) userId?: string,
  ): Promise<PaginatedAdminProjectsResponseDto> {
    return await this.projectsAdminService.list(limit ?? 10, offset ?? 0, { search, userId });
  }

  @RequireScopes('projects:admin')
  @Get(':id/summary')
  async summary(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string): Promise<ProjectSummaryResponseDto> {
    return await this.projectsAdminService.getSummary(id);
  }

  @RequireScopes('projects:admin')
  @Get(':id')
  async get(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string) {
    return await this.projectsAdminService.getById(id);
  }

  @RequireScopes('projects:admin')
  @Post()
  async create(@Body() dto: CreateAdminProjectDto): Promise<ProjectResponseDto> {
    return await this.projectsAdminService.create(dto);
  }

  @RequireScopes('projects:admin')
  @Post(':id')
  async update(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: UpdateAdminProjectDto,
  ): Promise<ProjectResponseDto> {
    return await this.projectsAdminService.update(id, dto);
  }

  /** Default range of the bill effort modal (unbilled time entries and billable trips). */
  @RequireScopes('projects:admin')
  @Get(':id/unbilled-effort-bounds')
  async unbilledEffortBounds(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<ProjectUnbilledTimeBoundsDto> {
    return await this.projectsAdminService.getUnbilledTimeBounds(id);
  }

  /** Former name of `unbilled-effort-bounds` (kept for API compatibility). */
  @RequireScopes('projects:admin')
  @Get(':id/unbilled-time-bounds')
  async unbilledTimeBounds(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<ProjectUnbilledTimeBoundsDto> {
    return await this.projectsAdminService.getUnbilledTimeBounds(id);
  }

  /** Spools the effort report PDF (console); the file is downloaded from the spooler once the job completed. */
  @RequireScopes('projects:admin', 'spooler:admin')
  @Post(':id/effort-report/spool')
  @HttpCode(202)
  async spoolEffortReport(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: ProjectEffortReportRequestDto,
    @Req() req: RequestWithUser,
  ): Promise<SpoolJobResponseDto> {
    if (!this.printouts) {
      throw new BadRequestException('The spooler is not available');
    }

    return mapSpoolJob(await this.printouts.spoolProjectEffortReport(id, dto, getUserFromRequest(req).userId));
  }

  @RequireScopes('projects:admin')
  @Post(':id/effort-report')
  async generateEffortReport(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: ProjectEffortReportRequestDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const buffer = await this.projectsAdminService.generateEffortReport(id, dto);

    res.setHeader('Content-Disposition', `attachment; filename="effort-report-${id}.pdf"`);

    return new StreamableFile(buffer, { type: 'application/pdf' });
  }

  /** Bill effort: unbilled time entries and billable business trips of the range on one invoice. */
  @RequireScopes('projects:admin')
  @Post(':id/bill-effort')
  async billEffort(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: BillProjectTimeDto,
    @Req() req: RequestWithUser,
  ): Promise<BillProjectTimeResponseDto> {
    const userInfo = getUserFromRequest(req);

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    return await this.projectsAdminService.billEffort(id, userInfo.userId, dto);
  }

  /** Former name of `bill-effort` (kept for API compatibility; bills travel too unless `includeTravel: false`). */
  @RequireScopes('projects:admin')
  @Post(':id/bill-time')
  async billTime(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: BillProjectTimeDto,
    @Req() req: RequestWithUser,
  ): Promise<BillProjectTimeResponseDto> {
    const userInfo = getUserFromRequest(req);

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    return await this.projectsAdminService.billTime(id, userInfo.userId, dto);
  }

  @RequireScopes('projects:admin')
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async delete(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string): Promise<void> {
    await this.projectsAdminService.delete(id);
  }

  private requireStatistics(): ProjectStatisticsService {
    if (!this.statistics) {
      throw new BadRequestException('Project statistics are not available');
    }

    return this.statistics;
  }
}
