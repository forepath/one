import type { RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, SignedIn } from '@forepath/shared/backend/util-access';
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, Put, Query, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';

import { NETWORK_MANAGER_WRITE_THROTTLE, uuidPipe } from '../constants/network-routes.constants';
import {
  AssignNetworkPresetDto,
  CreateNetworkPresetDto,
  type NetworkPresetAssignResultDto,
  type NetworkPresetDetailDto,
  type NetworkPresetDto,
  NetworkPresetListQueryDto,
  type NetworkPresetServiceDto,
  UpdateNetworkPresetDto,
} from '../dto/network-presets.dto';
import { NetworkManagerPresetsService } from '../services/presets/network-manager-presets.service';
import { customerActor } from '../utils/network-actors.utils';

/** Firewall and IDS / IPS presets of the caller; provided presets are read-only. */
@SignedIn()
@Controller('contributor/addon/network-manager')
export class NetworkPresetsController {
  constructor(private readonly presets: NetworkManagerPresetsService) {}

  /** Services with the add-on a preset can be assigned to. */
  @Get('services')
  @RequireScopes('network:read')
  async listServices(@Req() req?: RequestWithUser): Promise<NetworkPresetServiceDto[]> {
    return await this.presets.listServices(customerActor(req));
  }

  /** Own and provided presets of one kind. */
  @Get('presets')
  @RequireScopes('network:read')
  async list(@Query() query: NetworkPresetListQueryDto, @Req() req?: RequestWithUser): Promise<NetworkPresetDto[]> {
    return await this.presets.list(query.kind, customerActor(req));
  }

  @Post('presets')
  @RequireScopes('network:write')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  async create(@Body() dto: CreateNetworkPresetDto, @Req() req?: RequestWithUser): Promise<NetworkPresetDetailDto> {
    return await this.presets.create(dto, customerActor(req));
  }

  /** The preset with its services. */
  @Get('presets/:id')
  @RequireScopes('network:read')
  async get(@Param('id', uuidPipe) id: string, @Req() req?: RequestWithUser): Promise<NetworkPresetDetailDto> {
    return await this.presets.get(id, customerActor(req));
  }

  /** New content goes to servers without overrides by itself; the others wait for a confirmation. */
  @Put('presets/:id')
  @RequireScopes('network:write')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  async update(
    @Param('id', uuidPipe) id: string,
    @Body() dto: UpdateNetworkPresetDto,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkPresetDetailDto> {
    return await this.presets.update(id, dto, customerActor(req));
  }

  /** Refused while services use the preset. */
  @Delete('presets/:id')
  @RequireScopes('network:write')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id', uuidPipe) id: string, @Req() req?: RequestWithUser): Promise<void> {
    await this.presets.remove(id, customerActor(req));
  }

  /** Adds the preset to services; the rollout runs in the background, one server after another. */
  @Post('presets/:id/services')
  @RequireScopes('network:write')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  @HttpCode(HttpStatus.ACCEPTED)
  async assign(
    @Param('id', uuidPipe) id: string,
    @Body() dto: AssignNetworkPresetDto,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkPresetAssignResultDto> {
    return await this.presets.assign(id, dto.services, customerActor(req));
  }

  /** Goes on with a stopped rollout, for the services of the customer only. */
  @Post('presets/:id/rollout')
  @RequireScopes('network:write')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  @HttpCode(HttpStatus.OK)
  async resumeRollout(
    @Param('id', uuidPipe) id: string,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkPresetDetailDto> {
    return await this.presets.resumeRollout(id, customerActor(req));
  }
}
