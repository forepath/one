import { RequireScopes, UserRole, UsersRoles } from '@forepath/identity/backend';
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';

import type { MetricRange } from '../../../metrics/service-metrics.types';
import { isMetricRange } from '../../../metrics/service-metrics.utils';
import { ensureAdmin, getUserFromRequest, type RequestWithUser } from '../../../utils/billing-access.utils';
import {
  ContainerManagerComposeCreateDto,
  ContainerManagerComposeDeployOptionsDto,
  ContainerManagerComposeSaveDto,
} from '../dto/container-manager-compose.dto';
import {
  CONTAINER_MANAGER_CONTAINER_ACTIONS,
  type ContainerManagerContainersResponseDto,
  type ContainerManagerLogsResponseDto,
  type ContainerManagerActionResponseDto,
  type ContainerManagerComposeFilesDto,
  type ContainerManagerContainerAction,
  type ContainerManagerResourcesResponseDto,
  type ContainerManagerStatsHistoryResponseDto,
} from '../dto/container-manager.dto';
import { ContainerManagerComposeService } from '../services/container-manager-compose.service';
import { ContainerManagerService } from '../services/container-manager.service';

/** URL segment → removable resource type. */
const REMOVABLE_RESOURCE_PATHS: Record<string, 'image' | 'volume' | 'network'> = {
  images: 'image',
  volumes: 'volume',
  networks: 'network',
};

@Controller('admin/billing/subscriptions/:subscriptionId/items/:itemId/container-manager')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
export class AdminContainerManagerController {
  constructor(
    private readonly containerManagerService: ContainerManagerService,
    private readonly composeService: ContainerManagerComposeService,
  ) {}

  @Get('containers')
  @RequireScopes('subscriptions:admin')
  async listContainers(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<ContainerManagerContainersResponseDto> {
    const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

    ensureAdmin(userInfo);

    return await this.containerManagerService.listContainers(subscriptionId, itemId, { asAdmin: true });
  }

  @Get('containers/:containerId/stats-history')
  @RequireScopes('subscriptions:admin')
  async getStatsHistory(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Param('containerId') containerId: string,
    @Query('range') range?: string,
    @Req() req?: RequestWithUser,
  ): Promise<ContainerManagerStatsHistoryResponseDto> {
    const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

    ensureAdmin(userInfo);

    return await this.containerManagerService.getStatsHistory(subscriptionId, itemId, containerId, {
      asAdmin: true,
      ...this.parseOptionalRange(range),
    });
  }

  @Get('containers/:containerId/logs')
  @RequireScopes('subscriptions:admin')
  async getLogs(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Param('containerId') containerId: string,
    @Query('tail') tailRaw?: string,
    @Req() req?: RequestWithUser,
  ): Promise<ContainerManagerLogsResponseDto> {
    const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

    ensureAdmin(userInfo);

    return await this.containerManagerService.getLogs(subscriptionId, itemId, containerId, {
      asAdmin: true,
      tail: this.parseOptionalTail(tailRaw),
    });
  }

  @Get('resources')
  @RequireScopes('subscriptions:admin')
  async listResources(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<ContainerManagerResourcesResponseDto> {
    const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

    ensureAdmin(userInfo);

    return await this.containerManagerService.listResources(subscriptionId, itemId, { asAdmin: true });
  }

  /** Start, stop or restart a container. */
  @Post('containers/:containerId/:action')
  @RequireScopes('subscriptions:admin')
  @HttpCode(HttpStatus.OK)
  async runContainerAction(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Param('containerId') containerId: string,
    @Param('action') action: string,
    @Req() req?: RequestWithUser,
  ): Promise<ContainerManagerActionResponseDto> {
    const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

    ensureAdmin(userInfo);

    if (!(CONTAINER_MANAGER_CONTAINER_ACTIONS as readonly string[]).includes(action)) {
      throw new BadRequestException('action must be one of start, stop, restart');
    }

    return await this.containerManagerService.runContainerAction(
      subscriptionId,
      itemId,
      containerId,
      action as ContainerManagerContainerAction,
      { asAdmin: true, actorUserId: userInfo.userId ?? undefined },
    );
  }

  /** Installs Docker (and the compose plugin) in the background when the host has none. */
  @Post('docker/install')
  @RequireScopes('subscriptions:admin')
  @HttpCode(HttpStatus.ACCEPTED)
  async installDocker(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<{ started: boolean }> {
    const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

    ensureAdmin(userInfo);

    return await this.containerManagerService.installDocker(subscriptionId, itemId, {
      asAdmin: true,
      actorUserId: userInfo.userId ?? undefined,
    });
  }

  /** Compose file and `.env` of a project (contains secrets: write scope). */
  @Get('compose/:name')
  @RequireScopes('subscriptions:admin')
  async getComposeFiles(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Param('name') name: string,
    @Req() req?: RequestWithUser,
  ): Promise<ContainerManagerComposeFilesDto> {
    const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

    ensureAdmin(userInfo);

    return await this.composeService.getFiles(subscriptionId, itemId, name, {
      asAdmin: true,
      actorUserId: userInfo.userId ?? undefined,
    });
  }

  /** New project in `/opt/compose/<name>`: validate, optional pull, `up -d`. */
  @Post('compose')
  @RequireScopes('subscriptions:admin')
  async createCompose(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Body() dto: ContainerManagerComposeCreateDto,
    @Req() req?: RequestWithUser,
  ): Promise<ContainerManagerActionResponseDto> {
    const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

    ensureAdmin(userInfo);

    return await this.composeService.create(subscriptionId, itemId, dto, {
      asAdmin: true,
      actorUserId: userInfo.userId ?? undefined,
    });
  }

  /** Save the compose file and `.env`, then validate, optionally pull and `up -d`. */
  @Put('compose/:name')
  @RequireScopes('subscriptions:admin')
  async updateCompose(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Param('name') name: string,
    @Body() dto: ContainerManagerComposeSaveDto,
    @Req() req?: RequestWithUser,
  ): Promise<ContainerManagerActionResponseDto> {
    const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

    ensureAdmin(userInfo);

    return await this.composeService.update(subscriptionId, itemId, name, dto, {
      asAdmin: true,
      actorUserId: userInfo.userId ?? undefined,
    });
  }

  /** Re-apply the current files (force recreate), optionally pulling images and renewing anonymous volumes. */
  @Post('compose/:name/redeploy')
  @RequireScopes('subscriptions:admin')
  @HttpCode(HttpStatus.OK)
  async redeployCompose(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Param('name') name: string,
    @Body() dto: ContainerManagerComposeDeployOptionsDto,
    @Req() req?: RequestWithUser,
  ): Promise<ContainerManagerActionResponseDto> {
    const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

    ensureAdmin(userInfo);

    return await this.composeService.redeploy(subscriptionId, itemId, name, dto, {
      asAdmin: true,
      actorUserId: userInfo.userId ?? undefined,
    });
  }

  /** `docker compose down`; `volumes=true` also deletes the project's volumes. */
  @Delete('compose/:name')
  @RequireScopes('subscriptions:admin')
  async removeCompose(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Param('name') name: string,
    @Query('volumes') volumes?: string,
    @Req() req?: RequestWithUser,
  ): Promise<ContainerManagerActionResponseDto> {
    const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

    ensureAdmin(userInfo);

    return await this.composeService.remove(
      subscriptionId,
      itemId,
      name,
      { volumes: volumes === 'true' },
      { asAdmin: true, actorUserId: userInfo.userId ?? undefined },
    );
  }

  /** Remove an unused image, volume or network. */
  @Delete(':resourceType/:resourceId')
  @RequireScopes('subscriptions:admin')
  async removeResource(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Param('resourceType') resourceType: string,
    @Param('resourceId') resourceId: string,
    @Req() req?: RequestWithUser,
  ): Promise<ContainerManagerActionResponseDto> {
    const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

    ensureAdmin(userInfo);

    const type = REMOVABLE_RESOURCE_PATHS[resourceType];

    if (!type) {
      throw new BadRequestException('Only images, volumes and networks can be removed');
    }

    return await this.containerManagerService.removeResource(subscriptionId, itemId, type, resourceId, {
      asAdmin: true,
      actorUserId: userInfo.userId ?? undefined,
    });
  }

  private parseOptionalRange(raw: string | undefined): { range?: MetricRange } {
    if (raw == null || raw.trim() === '') {
      return {};
    }

    if (!isMetricRange(raw.trim())) {
      throw new BadRequestException('range must be one of 1h, 24h, 7d, 30d');
    }

    return { range: raw.trim() as MetricRange };
  }

  private parseOptionalTail(raw: string | undefined): number | undefined {
    if (raw == null || raw.trim() === '') {
      return undefined;
    }

    const parsed = Number.parseInt(raw, 10);

    if (!Number.isFinite(parsed)) {
      throw new BadRequestException('Invalid tail parameter');
    }

    return parsed;
  }
}
