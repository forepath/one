import { ensureAdmin, getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, UserRole, UsersRoles } from '@forepath/identity/backend';
import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';

import { ServerInfoResponseDto } from '../dto/server-info-response.dto';
import {
  SubscriptionItemDetailResponseDto,
  SubscriptionItemResponseDto,
  SubscriptionSshAccessKeyResponseDto,
} from '../dto/subscription-item-response.dto';
import { ServiceSuspensionResponseDto, SuspendServiceDto } from '../dto/suspend-service.dto';
import { UpdateSubscriptionItemDisplayNameDto } from '../dto/update-subscription-item-display-name.dto';
import { ServiceSuspensionSource } from '../entities/subscription-item.entity';
import { ServiceSuspensionService } from '../services/service-suspension.service';
import { SshHostKeyPinService } from '../services/ssh-host-key-pin.service';
import { ServerTeardownService } from '../subscriptions/services/server-teardown.service';
import { SubscriptionItemServerService } from '../subscriptions/services/subscription-item-server.service';
import { toServerInfoResponse } from '../utils/subscription-item-response.utils';

@Controller('admin/billing/subscriptions/:subscriptionId/items')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
export class AdminSubscriptionItemsController {
  constructor(
    private readonly subscriptionItemServerService: SubscriptionItemServerService,
    private readonly serviceSuspension: ServiceSuspensionService,
    private readonly sshHostKeyPins: SshHostKeyPinService,
    private readonly serverTeardown: ServerTeardownService,
  ) {}

  @Get(':itemId')
  @RequireScopes('subscriptions:admin')
  async getItemDetail(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<SubscriptionItemDetailResponseDto> {
    const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

    ensureAdmin(userInfo);

    return await this.subscriptionItemServerService.getItemDetailAsAdmin(subscriptionId, itemId);
  }

  @Get(':itemId/ssh-access-key')
  @RequireScopes('subscriptions:admin')
  async getSshAccessKey(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<SubscriptionSshAccessKeyResponseDto> {
    const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    ensureAdmin(userInfo);

    return await this.subscriptionItemServerService.getSshAccessKeyAsAdmin(subscriptionId, itemId, userInfo.userId);
  }

  @Post(':itemId/display-name')
  @RequireScopes('subscriptions:admin')
  async updateDisplayName(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Body() dto: UpdateSubscriptionItemDisplayNameDto,
    @Req() req?: RequestWithUser,
  ): Promise<SubscriptionItemResponseDto> {
    const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

    ensureAdmin(userInfo);

    return await this.subscriptionItemServerService.updateDisplayNameAsAdmin(
      subscriptionId,
      itemId,
      dto.displayName ?? null,
      userInfo.userId,
    );
  }

  @Get(':itemId/server-info')
  @RequireScopes('subscriptions:admin')
  async getServerInfo(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<ServerInfoResponseDto> {
    const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

    ensureAdmin(userInfo);

    const info = await this.subscriptionItemServerService.getServerInfoAsAdmin(subscriptionId, itemId);

    return toServerInfoResponse(info);
  }

  @Post(':itemId/actions/start')
  @RequireScopes('subscriptions:admin')
  async startServer(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<{ success: boolean }> {
    const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    ensureAdmin(userInfo);
    await this.subscriptionItemServerService.startServerAsAdmin(subscriptionId, itemId, userInfo.userId);

    return { success: true };
  }

  @Post(':itemId/actions/stop')
  @RequireScopes('subscriptions:admin')
  async stopServer(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<{ success: boolean }> {
    const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    ensureAdmin(userInfo);
    await this.subscriptionItemServerService.stopServerAsAdmin(subscriptionId, itemId, userInfo.userId);

    return { success: true };
  }

  @Post(':itemId/actions/restart')
  @RequireScopes('subscriptions:admin')
  async restartServer(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<{ success: boolean }> {
    const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    ensureAdmin(userInfo);
    await this.subscriptionItemServerService.restartServerAsAdmin(subscriptionId, itemId, userInfo.userId);

    return { success: true };
  }

  /**
   * Suspends a deployed service (independent of dunning, e.g. abuse): servers are powered off, every customer action
   * is rejected until an admin lifts the suspension. Admin suspensions are never lifted automatically.
   */
  @Post(':itemId/actions/suspend')
  @RequireScopes('subscriptions:admin')
  async suspend(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Body() dto: SuspendServiceDto,
    @Req() req?: RequestWithUser,
  ): Promise<ServiceSuspensionResponseDto> {
    const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    ensureAdmin(userInfo);

    return await this.serviceSuspension.suspend({
      subscriptionId,
      itemId,
      source: ServiceSuspensionSource.ADMIN,
      reason: dto?.reason ?? null,
      actorUserId: userInfo.userId,
    });
  }

  /** Lifts any suspension (admin or dunning) and restores the server's original power state. */
  @Post(':itemId/actions/unsuspend')
  @RequireScopes('subscriptions:admin')
  async unsuspend(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<ServiceSuspensionResponseDto> {
    const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    ensureAdmin(userInfo);

    return await this.serviceSuspension.unsuspend({ subscriptionId, itemId, actorUserId: userInfo.userId });
  }

  /**
   * Clears the pinned SSH host key (trust on first use) after a legitimate key change, e.g. a rebuilt or restored
   * server: the next connection pins the key the server presents then. Connections are refused while keys differ.
   */
  @Post(':itemId/actions/reset-ssh-host-key')
  @RequireScopes('subscriptions:admin')
  async resetSshHostKey(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<{ success: boolean }> {
    const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    ensureAdmin(userInfo);
    await this.sshHostKeyPins.resetForItem(subscriptionId, itemId, userInfo.userId);

    return { success: true };
  }

  /** Tries again to delete the leftover server of an ended service at the provider. */
  @Post(':itemId/actions/retry-server-deletion')
  @RequireScopes('subscriptions:admin')
  async retryServerDeletion(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<{ success: boolean }> {
    const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    ensureAdmin(userInfo);
    await this.serverTeardown.retryNow(subscriptionId, itemId, userInfo.userId);

    return { success: true };
  }

  /** Ends the deletion retries of a leftover server that is already gone; the provider is not called. */
  @Post(':itemId/actions/mark-server-deleted')
  @RequireScopes('subscriptions:admin')
  async markServerDeleted(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<{ success: boolean }> {
    const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    ensureAdmin(userInfo);
    await this.serverTeardown.markDeleted(subscriptionId, itemId, userInfo.userId);

    return { success: true };
  }
}
