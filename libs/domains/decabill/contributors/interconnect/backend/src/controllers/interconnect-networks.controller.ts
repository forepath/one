import type { RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, SignedIn } from '@forepath/shared/backend/util-access';
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';

import { INTERCONNECT_WRITE_THROTTLE, uuidPipe } from '../constants/interconnect-routes.constants';
import {
  type InterconnectChangeDto,
  type InterconnectJoinableServiceDto,
  InterconnectNetworkCreateDto,
  type InterconnectNetworkDetailDto,
  type InterconnectNetworkListDto,
  InterconnectNetworkUpdateDto,
} from '../dto/interconnect-networks.dto';
import { InterconnectHistoryService } from '../services/networks/interconnect-history.service';
import { InterconnectNetworksService } from '../services/networks/interconnect-networks.service';
import { InterconnectServerMembersService } from '../services/networks/interconnect-server-members.service';
import { customerActor } from '../utils/interconnect-actors.utils';

/** Networks, for customers. They only read when an add-on of theirs says so. */
@SignedIn()
@Controller('contributor/addon/interconnect')
export class InterconnectNetworksController {
  constructor(
    private readonly networks: InterconnectNetworksService,
    private readonly serverMembers: InterconnectServerMembersService,
    private readonly history: InterconnectHistoryService,
  ) {}

  /** Networks of the caller with counts, read-only flag and limits. */
  @RequireScopes('interconnect:read')
  @Get('networks')
  async listNetworks(@Req() req?: RequestWithUser): Promise<InterconnectNetworkListDto> {
    return await this.networks.listNetworks(customerActor(req));
  }

  /** Own services that can join a network (Interconnect active, server created) with their memberships. */
  @RequireScopes('interconnect:read')
  @Get('services')
  async listJoinableServices(@Req() req?: RequestWithUser): Promise<InterconnectJoinableServiceDto[]> {
    const options = customerActor(req);

    return await this.serverMembers.listJoinableServices(options.userId as string, options);
  }

  /** Creates a network (overlay allocated from the pool, IPv6 ULA /64 when enabled). */
  @RequireScopes('interconnect:write')
  @Throttle(INTERCONNECT_WRITE_THROTTLE)
  @Post('networks')
  @HttpCode(HttpStatus.CREATED)
  async createNetwork(
    @Body() dto: InterconnectNetworkCreateDto,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectNetworkDetailDto> {
    return await this.networks.createNetwork(dto, customerActor(req));
  }

  /** A network with its members, links and subnets. */
  @RequireScopes('interconnect:read')
  @Get('networks/:networkId')
  async getNetwork(
    @Param('networkId', uuidPipe) networkId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectNetworkDetailDto> {
    return await this.networks.getNetwork(networkId, customerActor(req));
  }

  /** Name, description, default transport, default policy, MTU. */
  @RequireScopes('interconnect:write')
  @Throttle(INTERCONNECT_WRITE_THROTTLE)
  @Patch('networks/:networkId')
  @HttpCode(HttpStatus.OK)
  async updateNetwork(
    @Param('networkId', uuidPipe) networkId: string,
    @Body() dto: InterconnectNetworkUpdateDto,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectNetworkDetailDto> {
    return await this.networks.updateNetwork(networkId, dto, customerActor(req));
  }

  /** Deletes the network (members leave, peerings are revoked). */
  @RequireScopes('interconnect:write')
  @Throttle(INTERCONNECT_WRITE_THROTTLE)
  @Delete('networks/:networkId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteNetwork(@Param('networkId', uuidPipe) networkId: string, @Req() req?: RequestWithUser): Promise<void> {
    await this.networks.deleteNetwork(networkId, customerActor(req));
  }

  /** Change history of the network (newest first). */
  @RequireScopes('interconnect:read')
  @Get('networks/:networkId/history')
  async listHistory(
    @Param('networkId', uuidPipe) networkId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectChangeDto[]> {
    return await this.history.listHistory(networkId, customerActor(req));
  }
}
