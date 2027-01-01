import { getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, UserRole, UsersRoles } from '@forepath/identity/backend';
import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  StreamableFile,
  UseGuards,
  HttpCode,
} from '@nestjs/common';

import { DatevExportScope } from '../constants/datev-export.constants';
import {
  TriggerDatevExportDto,
  type PaginatedAdminDatevExportsResponseDto,
  type TriggerDatevExportResponseDto,
} from '../dto/admin-datev-export.dto';
import type { AdminDatevExportListItemDto } from '../dto/admin-datev-export.dto';
import { DatevExportEnabledGuard } from '../guards/datev-export-enabled.guard';
import { DatevExportAdminService } from '../services/datev-export-admin.service';
import { SpoolViewTenantDto } from '../spooler/spool-download.dto';
import { SpoolDownloadService } from '../spooler/spool-download.service';
import { mapSpoolJob, type SpoolJobResponseDto } from '../spooler/spooler.dto';

@Controller('admin/billing/datev-exports')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
@RequireScopes('datev:admin')
@UseGuards(DatevExportEnabledGuard)
export class AdminDatevExportsController {
  constructor(
    private readonly datevExportAdminService: DatevExportAdminService,
    private readonly spoolDownloads: SpoolDownloadService,
  ) {}

  @Get()
  async listExports(
    @Query('limit', new ParseIntPipe({ optional: true })) limit = 20,
    @Query('offset', new ParseIntPipe({ optional: true })) offset = 0,
    @Query('year', new ParseIntPipe({ optional: true })) year?: number,
    @Query('scope') scope: DatevExportScope = DatevExportScope.TENANT,
    @Query('search') search?: string,
    @Query('viewTenantId') viewTenantId?: string,
  ): Promise<PaginatedAdminDatevExportsResponseDto> {
    return await this.datevExportAdminService.listExports(scope, limit, offset, year, search, viewTenantId);
  }

  @Get(':exportId')
  async getExport(
    @Param('exportId', ParseUUIDPipe) exportId: string,
    @Query('viewTenantId') viewTenantId?: string,
  ): Promise<AdminDatevExportListItemDto> {
    return await this.datevExportAdminService.getExport(exportId, viewTenantId);
  }

  /** Spools the export ZIP (console); downloaded from the spooler once the job completed. */
  @Post(':exportId/download/spool')
  @RequireScopes('datev:admin', 'spooler:admin')
  @HttpCode(202)
  async spoolDownload(
    @Param('exportId', ParseUUIDPipe) exportId: string,
    @Body() dto: SpoolViewTenantDto,
    @Req() req: RequestWithUser,
  ): Promise<SpoolJobResponseDto> {
    return mapSpoolJob(
      await this.spoolDownloads.datevExport(exportId, dto.viewTenantId, getUserFromRequest(req).userId),
    );
  }

  @Get(':exportId/download')
  async downloadExport(
    @Param('exportId', ParseUUIDPipe) exportId: string,
    @Query('viewTenantId') viewTenantId?: string,
  ): Promise<StreamableFile> {
    const { buffer, fileName } = await this.datevExportAdminService.downloadExport(exportId, viewTenantId);

    return new StreamableFile(buffer, {
      type: 'application/zip',
      disposition: `attachment; filename="${fileName}"`,
    });
  }

  @Post()
  async triggerExport(
    @Body() dto: TriggerDatevExportDto,
    @Req() req: RequestWithUser,
  ): Promise<TriggerDatevExportResponseDto> {
    const userInfo = getUserFromRequest(req);

    return await this.datevExportAdminService.triggerExport(userInfo.userId ?? 'admin', dto);
  }
}
