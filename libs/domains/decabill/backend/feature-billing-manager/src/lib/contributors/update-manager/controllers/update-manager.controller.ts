import { getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, SignedIn } from '@forepath/identity/backend';
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Req,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';

import {
  UpdateManagerAutomaticUpdatesDto,
  UpdateManagerHoldDto,
  UpdateManagerPackagesDto,
  UpdateManagerRebootDto,
  UpdateManagerRefreshDto,
  UpdateManagerUpgradeDto,
  type UpdateManagerHistoryResponseDto,
  type UpdateManagerOverviewDto,
  type UpdateManagerRebootResponseDto,
  type UpdateManagerRunDetailDto,
  type UpdateManagerRunDto,
  type UpdateManagerRunsResponseDto,
} from '../dto/update-manager.dto';
import { UpdateManagerService, type UpdateManagerAccessOptions } from '../services/update-manager.service';

/** Writes start tasks on the host: same limit as the Container Manager's writes. */
export const UPDATE_MANAGER_WRITE_THROTTLE = { default: { limit: 30, ttl: 60_000 } };

/** Customer API of the Update Manager add-on (own services; `system_updates:read` / `system_updates:write`). */
@SignedIn()
@Controller('subscriptions/:subscriptionId/items/:itemId/update-manager')
export class UpdateManagerController {
  constructor(private readonly updateManager: UpdateManagerService) {}

  /** Package managers, pending updates, held packages, reboot need and automatic updates (live from the host). */
  @Get('overview')
  @RequireScopes('system_updates:read')
  async getOverview(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<UpdateManagerOverviewDto> {
    return await this.updateManager.getOverview(subscriptionId, itemId, this.access(req));
  }

  /** Recent package transactions of the host (apt history or dnf history). */
  @Get('history')
  @RequireScopes('system_updates:read')
  async getHistory(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<UpdateManagerHistoryResponseDto> {
    return await this.updateManager.getHistory(subscriptionId, itemId, this.access(req));
  }

  /** Update tasks of the service, newest first. */
  @Get('runs')
  @RequireScopes('system_updates:read')
  async listRuns(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<UpdateManagerRunsResponseDto> {
    return await this.updateManager.listRuns(subscriptionId, itemId, this.access(req));
  }

  /** One update task with its output (live while it runs). */
  @Get('runs/:runId')
  @RequireScopes('system_updates:read')
  async getRun(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Param('runId', new ParseUUIDPipe({ version: '4' })) runId: string,
    @Req() req?: RequestWithUser,
  ): Promise<UpdateManagerRunDetailDto> {
    return await this.updateManager.getRun(subscriptionId, itemId, runId, this.access(req));
  }

  /** Refreshes the package lists (one manager or all). */
  @Post('refresh')
  @RequireScopes('system_updates:write')
  @Throttle(UPDATE_MANAGER_WRITE_THROTTLE)
  @HttpCode(HttpStatus.ACCEPTED)
  async refresh(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Body() body: UpdateManagerRefreshDto,
    @Req() req?: RequestWithUser,
  ): Promise<UpdateManagerRunDto> {
    return await this.updateManager.refresh(subscriptionId, itemId, body.manager, this.access(req));
  }

  /** Upgrades everything, only security updates or the selected packages. */
  @Post('upgrade')
  @RequireScopes('system_updates:write')
  @Throttle(UPDATE_MANAGER_WRITE_THROTTLE)
  @HttpCode(HttpStatus.ACCEPTED)
  async upgrade(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Body() body: UpdateManagerUpgradeDto,
    @Req() req?: RequestWithUser,
  ): Promise<UpdateManagerRunDto> {
    return await this.updateManager.upgrade(subscriptionId, itemId, body, this.access(req));
  }

  /** Installs packages. */
  @Post('packages/install')
  @RequireScopes('system_updates:write')
  @Throttle(UPDATE_MANAGER_WRITE_THROTTLE)
  @HttpCode(HttpStatus.ACCEPTED)
  async installPackages(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Body() body: UpdateManagerPackagesDto,
    @Req() req?: RequestWithUser,
  ): Promise<UpdateManagerRunDto> {
    return await this.updateManager.installPackages(subscriptionId, itemId, body, this.access(req));
  }

  /** Removes packages (protected packages and their dependencies are refused). */
  @Post('packages/remove')
  @RequireScopes('system_updates:write')
  @Throttle(UPDATE_MANAGER_WRITE_THROTTLE)
  @HttpCode(HttpStatus.ACCEPTED)
  async removePackages(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Body() body: UpdateManagerPackagesDto,
    @Req() req?: RequestWithUser,
  ): Promise<UpdateManagerRunDto> {
    return await this.updateManager.removePackages(subscriptionId, itemId, body, this.access(req));
  }

  /** Holds or releases packages (no updates while held). */
  @Post('packages/hold')
  @RequireScopes('system_updates:write')
  @Throttle(UPDATE_MANAGER_WRITE_THROTTLE)
  @HttpCode(HttpStatus.ACCEPTED)
  async holdPackages(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Body() body: UpdateManagerHoldDto,
    @Req() req?: RequestWithUser,
  ): Promise<UpdateManagerRunDto> {
    return await this.updateManager.holdPackages(subscriptionId, itemId, body, this.access(req));
  }

  /** Sets automatic updates (off, security or all). */
  @Put('automatic-updates')
  @RequireScopes('system_updates:write')
  @Throttle(UPDATE_MANAGER_WRITE_THROTTLE)
  @HttpCode(HttpStatus.ACCEPTED)
  async setAutomaticUpdates(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Body() body: UpdateManagerAutomaticUpdatesDto,
    @Req() req?: RequestWithUser,
  ): Promise<UpdateManagerRunDto> {
    return await this.updateManager.setAutomaticUpdates(subscriptionId, itemId, body.mode, this.access(req));
  }

  /** Reboots the server in 15 seconds (body `{ confirm: true }`; refused while a task or a network change is pending). */
  @Post('reboot')
  @RequireScopes('system_updates:write')
  @Throttle(UPDATE_MANAGER_WRITE_THROTTLE)
  @HttpCode(HttpStatus.ACCEPTED)
  async reboot(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Body() body: UpdateManagerRebootDto,
    @Req() req?: RequestWithUser,
  ): Promise<UpdateManagerRebootResponseDto> {
    if (body?.confirm !== true) {
      throw new BadRequestException('Confirm the reboot with { "confirm": true }');
    }

    return await this.updateManager.reboot(subscriptionId, itemId, this.access(req));
  }

  /** Installs the Update Manager tooling (unattended-upgrades or dnf-automatic and plugins). */
  @Post('tooling/install')
  @RequireScopes('system_updates:write')
  @Throttle(UPDATE_MANAGER_WRITE_THROTTLE)
  @HttpCode(HttpStatus.ACCEPTED)
  async installTooling(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<UpdateManagerRunDto> {
    return await this.updateManager.installTooling(subscriptionId, itemId, this.access(req));
  }

  private access(req?: RequestWithUser): UpdateManagerAccessOptions {
    const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    return { userId: userInfo.userId };
  }
}
