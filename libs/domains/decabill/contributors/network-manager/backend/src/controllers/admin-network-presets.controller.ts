import type { RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, UserRole, UsersRoles } from '@forepath/shared/backend/util-access';
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, Put, Query, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';

import { NETWORK_MANAGER_WRITE_THROTTLE, uuidPipe } from '../constants/network-routes.constants';
import {
  AdminCreateNetworkPresetDto,
  AssignNetworkPresetDto,
  type NetworkPresetAssignResultDto,
  type NetworkPresetDetailDto,
  type NetworkPresetDto,
  NetworkPresetListQueryDto,
  type NetworkPresetServiceDto,
  NetworkPresetServicesQueryDto,
  UpdateNetworkPresetDto,
} from '../dto/network-presets.dto';
import { NetworkManagerPresetsService } from '../services/presets/network-manager-presets.service';
import { adminActor } from '../utils/network-actors.utils';

/** Firewall and IDS / IPS presets of every customer and the provided ones (`network:admin`). */
@Controller('admin/billing/contributor/addon/network-manager')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
export class AdminNetworkPresetsController {
  constructor(private readonly presets: NetworkManagerPresetsService) {}

  /** Services with the add-on a preset can be assigned to (of the customer `userId`). */
  @Get('services')
  @RequireScopes('network:admin')
  async listServices(
    @Query() query: NetworkPresetServicesQueryDto,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkPresetServiceDto[]> {
    return await this.presets.listServices(adminActor(req), query.userId);
  }

  /** Presets of every customer and the provided ones. */
  @Get('presets')
  @RequireScopes('network:admin')
  async list(@Query() query: NetworkPresetListQueryDto, @Req() req?: RequestWithUser): Promise<NetworkPresetDto[]> {
    return await this.presets.list(query.kind, adminActor(req));
  }

  /** Without `userId` the preset is provided to every customer. */
  @Post('presets')
  @RequireScopes('network:admin')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  async create(
    @Body() dto: AdminCreateNetworkPresetDto,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkPresetDetailDto> {
    return await this.presets.create(dto, adminActor(req));
  }

  /** The preset with its services. */
  @Get('presets/:id')
  @RequireScopes('network:admin')
  async get(@Param('id', uuidPipe) id: string, @Req() req?: RequestWithUser): Promise<NetworkPresetDetailDto> {
    return await this.presets.get(id, adminActor(req));
  }

  /** New content goes to servers without overrides by itself; the others wait for a confirmation. */
  @Put('presets/:id')
  @RequireScopes('network:admin')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  async update(
    @Param('id', uuidPipe) id: string,
    @Body() dto: UpdateNetworkPresetDto,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkPresetDetailDto> {
    return await this.presets.update(id, dto, adminActor(req));
  }

  /** Refused while services use the preset. */
  @Delete('presets/:id')
  @RequireScopes('network:admin')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id', uuidPipe) id: string, @Req() req?: RequestWithUser): Promise<void> {
    await this.presets.remove(id, adminActor(req));
  }

  /** Adds the preset to services; the rollout runs in the background, one server after another. */
  @Post('presets/:id/services')
  @RequireScopes('network:admin')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  @HttpCode(HttpStatus.ACCEPTED)
  async assign(
    @Param('id', uuidPipe) id: string,
    @Body() dto: AssignNetworkPresetDto,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkPresetAssignResultDto> {
    return await this.presets.assign(id, dto.services, adminActor(req));
  }

  /** Goes on with a stopped rollout, for every customer. */
  @Post('presets/:id/rollout')
  @RequireScopes('network:admin')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  @HttpCode(HttpStatus.OK)
  async resumeRollout(
    @Param('id', uuidPipe) id: string,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkPresetDetailDto> {
    return await this.presets.resumeRollout(id, adminActor(req));
  }
}
