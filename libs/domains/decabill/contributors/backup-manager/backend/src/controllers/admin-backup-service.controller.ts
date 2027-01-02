import type { RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, UserRole, UsersRoles } from '@forepath/shared/backend/util-access';
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, Put, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';

import { BACKUP_WRITE_THROTTLE, uuidPipe } from '../constants/backup-routes.constants';
import {
  type BackupContentOptionsDto,
  type BackupPlanDto,
  BackupPlanInputDto,
  type BackupServiceOverviewDto,
} from '../dto/backup-manager.dto';
import { BackupPlansService } from '../services/backup-plans.service';
import { adminActor } from '../utils/backup-actors.utils';

/** The "Backups" tab of any service for admins and managers (`backups:admin`). */
@Controller('admin/billing/subscriptions/:subscriptionId/items/:itemId/backup-manager')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
export class AdminBackupServiceController {
  constructor(private readonly plans: BackupPlansService) {}

  @Get()
  @RequireScopes('backups:admin')
  async overview(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<BackupServiceOverviewDto> {
    return await this.plans.overview(subscriptionId, itemId, adminActor(req));
  }

  /** Compose projects, volumes and applications a plan can select (read live from the server). */
  @Get('content-options')
  @RequireScopes('backups:admin')
  async contentOptions(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<BackupContentOptionsDto> {
    return await this.plans.contentOptions(subscriptionId, itemId, adminActor(req));
  }

  /** Installs the backup tools again after a failed setup. */
  @Post('setup')
  @RequireScopes('backups:admin')
  @Throttle(BACKUP_WRITE_THROTTLE)
  @HttpCode(HttpStatus.ACCEPTED)
  async setup(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<void> {
    await this.plans.retrySetup(subscriptionId, itemId, adminActor(req));
  }

  @Post('plans')
  @RequireScopes('backups:admin')
  @Throttle(BACKUP_WRITE_THROTTLE)
  async createPlan(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Body() dto: BackupPlanInputDto,
    @Req() req?: RequestWithUser,
  ): Promise<BackupPlanDto> {
    return await this.plans.create(subscriptionId, itemId, dto, adminActor(req));
  }

  @Put('plans/:planId')
  @RequireScopes('backups:admin')
  @Throttle(BACKUP_WRITE_THROTTLE)
  async updatePlan(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Param('planId', uuidPipe) planId: string,
    @Body() dto: BackupPlanInputDto,
    @Req() req?: RequestWithUser,
  ): Promise<BackupPlanDto> {
    return await this.plans.update(subscriptionId, itemId, planId, dto, adminActor(req));
  }

  @Delete('plans/:planId')
  @RequireScopes('backups:admin')
  @Throttle(BACKUP_WRITE_THROTTLE)
  @HttpCode(HttpStatus.NO_CONTENT)
  async removePlan(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Param('planId', uuidPipe) planId: string,
    @Req() req?: RequestWithUser,
  ): Promise<void> {
    await this.plans.remove(subscriptionId, itemId, planId, adminActor(req));
  }

  /** Starts a backup now. */
  @Post('plans/:planId/run')
  @RequireScopes('backups:admin')
  @Throttle(BACKUP_WRITE_THROTTLE)
  @HttpCode(HttpStatus.ACCEPTED)
  async runPlan(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Param('planId', uuidPipe) planId: string,
    @Req() req?: RequestWithUser,
  ): Promise<{ id: string }> {
    return await this.plans.runNow(subscriptionId, itemId, planId, adminActor(req));
  }
}
