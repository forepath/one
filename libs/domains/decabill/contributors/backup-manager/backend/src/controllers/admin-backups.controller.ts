import type { RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, UserRole, UsersRoles } from '@forepath/shared/backend/util-access';
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, Put, Query, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';

import { BACKUP_WRITE_THROTTLE, uuidPipe } from '../constants/backup-routes.constants';
import {
  type BackupBrowseDto,
  BackupBrowseQueryDto,
  BackupListQueryDto,
  type BackupRestoreDto,
  type BackupRestoreListDto,
  BackupRestoreQueryDto,
  type BackupRunDetailDto,
  type BackupRunListDto,
  type BackupServiceRowDto,
  type BackupTargetDto,
  BackupUserQueryDto,
  CreateBackupRestoreDto,
  CreateBackupTargetDto,
  DeleteBackupQueryDto,
  TestBackupTargetDto,
  UpdateBackupTargetDto,
} from '../dto/backup-manager.dto';
import { BackupPlansService } from '../services/backup-plans.service';
import { BackupRestoresService } from '../services/backup-restores.service';
import { BackupRunsService } from '../services/backup-runs.service';
import { BackupTargetsService } from '../services/backup-targets.service';
import { adminActor } from '../utils/backup-actors.utils';

/** Backup targets, backups and restores of every customer for admins and managers (`backups:admin`). */
@Controller('admin/billing/contributor/addon/backup-manager')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
export class AdminBackupsController {
  constructor(
    private readonly targets: BackupTargetsService,
    private readonly plans: BackupPlansService,
    private readonly runs: BackupRunsService,
    private readonly restores: BackupRestoresService,
  ) {}

  /** Services with backups of one customer (`userId`): filters, connection tests and restore destinations. */
  @Get('services')
  @RequireScopes('backups:admin')
  async listServices(@Query() query: BackupUserQueryDto, @Req() req?: RequestWithUser): Promise<BackupServiceRowDto[]> {
    return await this.plans.listServices(adminActor(req), query.userId);
  }

  @Get('targets')
  @RequireScopes('backups:admin')
  async listTargets(@Query() query: BackupUserQueryDto, @Req() req?: RequestWithUser): Promise<BackupTargetDto[]> {
    return await this.targets.list(adminActor(req), query.userId);
  }

  @Post('targets')
  @RequireScopes('backups:admin')
  @Throttle(BACKUP_WRITE_THROTTLE)
  async createTarget(@Body() dto: CreateBackupTargetDto, @Req() req?: RequestWithUser): Promise<BackupTargetDto> {
    return await this.targets.create(dto, adminActor(req));
  }

  @Get('targets/:id')
  @RequireScopes('backups:admin')
  async getTarget(@Param('id', uuidPipe) id: string, @Req() req?: RequestWithUser): Promise<BackupTargetDto> {
    return await this.targets.get(id, adminActor(req));
  }

  /** Omitted credentials stay; a changed address needs them again. */
  @Put('targets/:id')
  @RequireScopes('backups:admin')
  @Throttle(BACKUP_WRITE_THROTTLE)
  async updateTarget(
    @Param('id', uuidPipe) id: string,
    @Body() dto: UpdateBackupTargetDto,
    @Req() req?: RequestWithUser,
  ): Promise<BackupTargetDto> {
    return await this.targets.update(id, dto, adminActor(req));
  }

  @Delete('targets/:id')
  @RequireScopes('backups:admin')
  @Throttle(BACKUP_WRITE_THROTTLE)
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeTarget(@Param('id', uuidPipe) id: string, @Req() req?: RequestWithUser): Promise<void> {
    await this.targets.remove(id, adminActor(req));
  }

  @Post('targets/:id/default')
  @RequireScopes('backups:admin')
  @Throttle(BACKUP_WRITE_THROTTLE)
  @HttpCode(HttpStatus.OK)
  async setDefaultTarget(@Param('id', uuidPipe) id: string, @Req() req?: RequestWithUser): Promise<BackupTargetDto> {
    return await this.targets.setDefault(id, adminActor(req));
  }

  /** Writes, reads and deletes a small file from the named service's server. */
  @Post('targets/:id/test')
  @RequireScopes('backups:admin')
  @Throttle(BACKUP_WRITE_THROTTLE)
  @HttpCode(HttpStatus.OK)
  async testTarget(
    @Param('id', uuidPipe) id: string,
    @Body() dto: TestBackupTargetDto,
    @Req() req?: RequestWithUser,
  ): Promise<BackupTargetDto> {
    return await this.targets.test(id, dto.subscriptionItemId, adminActor(req));
  }

  @Get('backups')
  @RequireScopes('backups:admin')
  async listBackups(@Query() query: BackupListQueryDto, @Req() req?: RequestWithUser): Promise<BackupRunListDto> {
    return await this.runs.list(query, adminActor(req));
  }

  @Get('backups/:id')
  @RequireScopes('backups:admin')
  async getBackup(@Param('id', uuidPipe) id: string, @Req() req?: RequestWithUser): Promise<BackupRunDetailDto> {
    return await this.runs.get(id, adminActor(req));
  }

  /** Deletes the backup and its data (`keepData=true`: only the entry here). */
  @Delete('backups/:id')
  @RequireScopes('backups:admin')
  @Throttle(BACKUP_WRITE_THROTTLE)
  @HttpCode(HttpStatus.ACCEPTED)
  async removeBackup(
    @Param('id', uuidPipe) id: string,
    @Query() query: DeleteBackupQueryDto,
    @Req() req?: RequestWithUser,
  ): Promise<void> {
    await this.runs.remove(id, query.keepData === 'true', adminActor(req));
  }

  @Post('backups/:id/cancel')
  @RequireScopes('backups:admin')
  @Throttle(BACKUP_WRITE_THROTTLE)
  @HttpCode(HttpStatus.NO_CONTENT)
  async cancelBackup(@Param('id', uuidPipe) id: string, @Req() req?: RequestWithUser): Promise<void> {
    await this.runs.cancel(id, adminActor(req));
  }

  /** One folder of a backup, read live through a server of the customer. */
  @Get('backups/:id/browse')
  @RequireScopes('backups:admin')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  async browseBackup(
    @Param('id', uuidPipe) id: string,
    @Query() query: BackupBrowseQueryDto,
    @Req() req?: RequestWithUser,
  ): Promise<BackupBrowseDto> {
    return await this.runs.browse(id, query.path, query.viaItemId, adminActor(req));
  }

  @Post('backups/:id/restore')
  @RequireScopes('backups:admin')
  @Throttle(BACKUP_WRITE_THROTTLE)
  @HttpCode(HttpStatus.ACCEPTED)
  async restoreBackup(
    @Param('id', uuidPipe) id: string,
    @Body() dto: CreateBackupRestoreDto,
    @Req() req?: RequestWithUser,
  ): Promise<BackupRestoreDto> {
    return await this.restores.create(id, dto, adminActor(req));
  }

  @Get('restores')
  @RequireScopes('backups:admin')
  async listRestores(
    @Query() query: BackupRestoreQueryDto,
    @Req() req?: RequestWithUser,
  ): Promise<BackupRestoreListDto> {
    return await this.restores.list(query, adminActor(req));
  }

  @Get('restores/:id')
  @RequireScopes('backups:admin')
  async getRestore(@Param('id', uuidPipe) id: string, @Req() req?: RequestWithUser): Promise<BackupRestoreDto> {
    return await this.restores.get(id, adminActor(req));
  }

  @Post('restores/:id/cancel')
  @RequireScopes('backups:admin')
  @Throttle(BACKUP_WRITE_THROTTLE)
  @HttpCode(HttpStatus.NO_CONTENT)
  async cancelRestore(@Param('id', uuidPipe) id: string, @Req() req?: RequestWithUser): Promise<void> {
    await this.restores.cancel(id, adminActor(req));
  }
}
