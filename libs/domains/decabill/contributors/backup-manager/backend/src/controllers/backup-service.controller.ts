import type { RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, SignedIn } from '@forepath/shared/backend/util-access';
import { Body, Controller, Delete, Get, Header, HttpCode, HttpStatus, Param, Post, Put, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';

import { BACKUP_WRITE_THROTTLE, uuidPipe } from '../constants/backup-routes.constants';
import {
  type BackupContentOptionsDto,
  type BackupPlanDto,
  BackupPlanInputDto,
  type BackupRecoveryKitDto,
  BackupRecoveryKitRequestDto,
  type BackupServiceOverviewDto,
} from '../dto/backup-manager.dto';
import { BackupPlansService } from '../services/backup-plans.service';
import { BackupRunsService } from '../services/backup-runs.service';
import { customerActor } from '../utils/backup-actors.utils';

/** The "Backups" tab of the caller's own service (`backups:read`; changes `backups:write`). */
@SignedIn()
@Controller('subscriptions/:subscriptionId/items/:itemId/backup-manager')
export class BackupServiceController {
  constructor(
    private readonly plans: BackupPlansService,
    private readonly runs: BackupRunsService,
  ) {}

  @Get()
  @RequireScopes('backups:read')
  async overview(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<BackupServiceOverviewDto> {
    return await this.plans.overview(subscriptionId, itemId, customerActor(req));
  }

  /** Compose projects, volumes and applications a plan can select (read live from the server). */
  @Get('content-options')
  @RequireScopes('backups:read')
  async contentOptions(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<BackupContentOptionsDto> {
    return await this.plans.contentOptions(subscriptionId, itemId, customerActor(req));
  }

  /** Installs the backup tools again after a failed setup. */
  @Post('setup')
  @RequireScopes('backups:write')
  @Throttle(BACKUP_WRITE_THROTTLE)
  @HttpCode(HttpStatus.ACCEPTED)
  async setup(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<void> {
    await this.plans.retrySetup(subscriptionId, itemId, customerActor(req));
  }

  @Post('plans')
  @RequireScopes('backups:write')
  @Throttle(BACKUP_WRITE_THROTTLE)
  async createPlan(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Body() dto: BackupPlanInputDto,
    @Req() req?: RequestWithUser,
  ): Promise<BackupPlanDto> {
    return await this.plans.create(subscriptionId, itemId, dto, customerActor(req));
  }

  @Put('plans/:planId')
  @RequireScopes('backups:write')
  @Throttle(BACKUP_WRITE_THROTTLE)
  async updatePlan(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Param('planId', uuidPipe) planId: string,
    @Body() dto: BackupPlanInputDto,
    @Req() req?: RequestWithUser,
  ): Promise<BackupPlanDto> {
    return await this.plans.update(subscriptionId, itemId, planId, dto, customerActor(req));
  }

  @Delete('plans/:planId')
  @RequireScopes('backups:write')
  @Throttle(BACKUP_WRITE_THROTTLE)
  @HttpCode(HttpStatus.NO_CONTENT)
  async removePlan(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Param('planId', uuidPipe) planId: string,
    @Req() req?: RequestWithUser,
  ): Promise<void> {
    await this.plans.remove(subscriptionId, itemId, planId, customerActor(req));
  }

  /** Starts a backup now. */
  @Post('plans/:planId/run')
  @RequireScopes('backups:write')
  @Throttle(BACKUP_WRITE_THROTTLE)
  @HttpCode(HttpStatus.ACCEPTED)
  async runPlan(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Param('planId', uuidPipe) planId: string,
    @Req() req?: RequestWithUser,
  ): Promise<{ id: string }> {
    return await this.plans.runNow(subscriptionId, itemId, planId, customerActor(req));
  }

  /** Folders and encryption passwords of the backup sets, after confirming the account (never for admins). */
  @Post('recovery-kit')
  @RequireScopes('backups:write')
  @Throttle(BACKUP_WRITE_THROTTLE)
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  async recoveryKit(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Body() dto: BackupRecoveryKitRequestDto,
    @Req() req?: RequestWithUser,
  ): Promise<BackupRecoveryKitDto> {
    const { userId } = customerActor(req);
    const sid = (req?.user as { sid?: string } | undefined)?.sid;

    return await this.runs.recoveryKit(subscriptionId, itemId, dto, { userId, ...(sid ? { sid } : {}) });
  }
}
