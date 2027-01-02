import { getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, SignedIn } from '@forepath/shared/backend/util-access';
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

import { UPDATE_MANAGER_WRITE_THROTTLE } from '../constants/update-manager.constants';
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
import { UpdateManagerService } from '../services/update-manager.service';

function customerOptions(req?: RequestWithUser): { userId: string } {
  const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

  if (!userInfo.userId) {
    throw new BadRequestException('User not authenticated');
  }

  return { userId: userInfo.userId };
}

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
    return await this.updateManager.getOverview(subscriptionId, itemId, customerOptions(req));
  }

  /** Recent package transactions of the host (apt history or dnf history). */
  @Get('history')
  @RequireScopes('system_updates:read')
  async getHistory(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<UpdateManagerHistoryResponseDto> {
    return await this.updateManager.getHistory(subscriptionId, itemId, customerOptions(req));
  }

  /** Update tasks of the service, newest first. */
  @Get('runs')
  @RequireScopes('system_updates:read')
  async listRuns(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<UpdateManagerRunsResponseDto> {
    return await this.updateManager.listRuns(subscriptionId, itemId, customerOptions(req));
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
    return await this.updateManager.getRun(subscriptionId, itemId, runId, customerOptions(req));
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
    return await this.updateManager.refresh(subscriptionId, itemId, body.manager, customerOptions(req));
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
    return await this.updateManager.upgrade(subscriptionId, itemId, body, customerOptions(req));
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
    return await this.updateManager.installPackages(subscriptionId, itemId, body, customerOptions(req));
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
    return await this.updateManager.removePackages(subscriptionId, itemId, body, customerOptions(req));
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
    return await this.updateManager.holdPackages(subscriptionId, itemId, body, customerOptions(req));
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
    return await this.updateManager.setAutomaticUpdates(subscriptionId, itemId, body.mode, customerOptions(req));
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

    return await this.updateManager.reboot(subscriptionId, itemId, customerOptions(req));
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
    return await this.updateManager.installTooling(subscriptionId, itemId, customerOptions(req));
  }
}
