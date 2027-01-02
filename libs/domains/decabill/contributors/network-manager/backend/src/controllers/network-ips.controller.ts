import type { RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, SignedIn } from '@forepath/shared/backend/util-access';
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Put, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';

import { NETWORK_MANAGER_WRITE_THROTTLE, uuidPipe } from '../constants/network-routes.constants';
import {
  NetworkIpsAddressDto,
  type NetworkIpsBlockResultDto,
  NetworkIpsEnableDto,
  NetworkIpsSettingsDto,
  type NetworkIpsStateDto,
} from '../dto/network-ips.dto';
import type { NetworkChangeResultDto } from '../dto/network-overview.dto';
import { NetworkManagerIpsService } from '../services/ips/network-manager-ips.service';
import { customerActor } from '../utils/network-actors.utils';

/** IDS / IPS of the caller's own services. */
@SignedIn()
@Controller('subscriptions/:subscriptionId/items/:itemId/network-manager')
export class NetworkIpsController {
  constructor(private readonly ips: NetworkManagerIpsService) {}

  /** IDS / IPS of the server: settings and, while it is on, the blocked addresses (live, never stored). */
  @Get('ips')
  @RequireScopes('network:read')
  async getIps(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkIpsStateDto> {
    return await this.ips.getState(subscriptionId, itemId, customerActor(req));
  }

  /** Installs and starts IDS / IPS in the background (an existing Fail2Ban setup keeps its jails). */
  @Post('ips/enable')
  @RequireScopes('network:write')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  @HttpCode(HttpStatus.ACCEPTED)
  async enableIps(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Body() dto: NetworkIpsEnableDto,
    @Req() req?: RequestWithUser,
  ): Promise<{ started: boolean }> {
    return await this.ips.enable(subscriptionId, itemId, dto, customerActor(req));
  }

  /** Removes IDS / IPS and its blocks in the background; an IDS / IPS preset is detached. */
  @Post('ips/disable')
  @RequireScopes('network:write')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  @HttpCode(HttpStatus.ACCEPTED)
  async disableIps(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<{ started: boolean }> {
    return await this.ips.disable(subscriptionId, itemId, customerActor(req));
  }

  /** Mode, protections and allowlist (with a preset: the allowlist only). */
  @Put('ips/settings')
  @RequireScopes('network:write')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  async updateIps(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Body() dto: NetworkIpsSettingsDto,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    return await this.ips.updateSettings(subscriptionId, itemId, dto, customerActor(req));
  }

  /** Blocks one address until it is unblocked (never one that is needed to reach the server). */
  @Post('ips/block')
  @RequireScopes('network:write')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  @HttpCode(HttpStatus.OK)
  async blockAddress(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Body() dto: NetworkIpsAddressDto,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkIpsBlockResultDto> {
    return await this.ips.block(subscriptionId, itemId, dto.address, customerActor(req));
  }

  /** Unblocks one address in every protection. */
  @Post('ips/unblock')
  @RequireScopes('network:write')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  @HttpCode(HttpStatus.OK)
  async unblockAddress(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Body() dto: NetworkIpsAddressDto,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkIpsBlockResultDto> {
    return await this.ips.unblock(subscriptionId, itemId, dto.address, customerActor(req));
  }
}
