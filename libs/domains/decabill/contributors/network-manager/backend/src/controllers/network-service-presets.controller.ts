import type { RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, SignedIn } from '@forepath/shared/backend/util-access';
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, Put, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';

import { NETWORK_MANAGER_WRITE_THROTTLE, uuidPipe } from '../constants/network-routes.constants';
import {
  AssignServicePresetDto,
  NetworkPresetOverridesDto,
  type NetworkServicePresetDto,
  type NetworkServicePresetsDto,
} from '../dto/network-presets.dto';
import { NetworkManagerServicePresetsService } from '../services/presets/network-manager-service-presets.service';
import { customerActor } from '../utils/network-actors.utils';

/** Presets of the caller's own services. */
@SignedIn()
@Controller('subscriptions/:subscriptionId/items/:itemId/network-manager')
export class NetworkServicePresetsController {
  constructor(private readonly presets: NetworkManagerServicePresetsService) {}

  /** Presets of the service and the ones that can be added. */
  @Get('presets')
  @RequireScopes('network:read')
  async getPresets(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkServicePresetsDto> {
    return await this.presets.servicePresets(subscriptionId, itemId, customerActor(req));
  }

  /** Adds a preset (firewall rules at once, IDS / IPS in the background). */
  @Post('presets')
  @RequireScopes('network:write')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  @HttpCode(HttpStatus.OK)
  async assignPreset(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Body() dto: AssignServicePresetDto,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkServicePresetDto> {
    return await this.presets.assignToService(subscriptionId, itemId, dto.presetId, customerActor(req));
  }

  /** Switches rules or protections of the preset on or off for this service only. */
  @Put('presets/:assignmentId/overrides')
  @RequireScopes('network:write')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  async setPresetOverrides(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Param('assignmentId', uuidPipe) assignmentId: string,
    @Body() dto: NetworkPresetOverridesDto,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkServicePresetDto> {
    return await this.presets.setOverrides(subscriptionId, itemId, assignmentId, dto.overrides, customerActor(req));
  }

  /** Brings the service to the newest version of the preset (confirms an update, or tries again). */
  @Post('presets/:assignmentId/update')
  @RequireScopes('network:write')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  @HttpCode(HttpStatus.OK)
  async updatePreset(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Param('assignmentId', uuidPipe) assignmentId: string,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkServicePresetDto> {
    return await this.presets.updateService(subscriptionId, itemId, assignmentId, customerActor(req));
  }

  /** Detaches the preset; its rules and settings stay as own ones of the service. */
  @Delete('presets/:assignmentId')
  @RequireScopes('network:write')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  @HttpCode(HttpStatus.NO_CONTENT)
  async detachPreset(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Param('assignmentId', uuidPipe) assignmentId: string,
    @Req() req?: RequestWithUser,
  ): Promise<void> {
    await this.presets.detach(subscriptionId, itemId, assignmentId, customerActor(req));
  }
}
