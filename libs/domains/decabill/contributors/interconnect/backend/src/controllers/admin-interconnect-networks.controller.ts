import type { RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, UserRole, UsersRoles } from '@forepath/shared/backend/util-access';
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Query, Req } from '@nestjs/common';

import { uuidPipe } from '../constants/interconnect-routes.constants';
import {
  InterconnectAdminJoinableServicesQueryDto,
  type InterconnectAdminNetworkListDto,
  InterconnectAdminNetworkQueryDto,
  type InterconnectChangeDto,
  type InterconnectJoinableServiceDto,
  type InterconnectNetworkDetailDto,
  InterconnectNetworkUpdateDto,
} from '../dto/interconnect-networks.dto';
import { InterconnectHistoryService } from '../services/networks/interconnect-history.service';
import { InterconnectNetworksService } from '../services/networks/interconnect-networks.service';
import { InterconnectServerMembersService } from '../services/networks/interconnect-server-members.service';
import { adminActor } from '../utils/interconnect-actors.utils';

/** Networks, for administrators and managers (`interconnect:admin`, always writable). */
@Controller('admin/billing/contributor/addon/interconnect')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
export class AdminInterconnectNetworksController {
  constructor(
    private readonly networks: InterconnectNetworksService,
    private readonly serverMembers: InterconnectServerMembersService,
    private readonly history: InterconnectHistoryService,
  ) {}

  /** Networks of every customer (owner, search, paging). */
  @Get('networks')
  @RequireScopes('interconnect:admin')
  async listNetworks(
    @Query() query: InterconnectAdminNetworkQueryDto,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectAdminNetworkListDto> {
    adminActor(req);

    return await this.networks.listAdminNetworks(query);
  }

  /** Services of a customer (`userId`, the network owner) that can join a network, with their memberships. */
  @Get('services')
  @RequireScopes('interconnect:admin')
  async listJoinableServices(
    @Query() query: InterconnectAdminJoinableServicesQueryDto,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectJoinableServiceDto[]> {
    return await this.serverMembers.listJoinableServices(query.userId, adminActor(req));
  }

  /** A network with its members, links and subnets. */
  @Get('networks/:networkId')
  @RequireScopes('interconnect:admin')
  async getNetwork(
    @Param('networkId', uuidPipe) networkId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectNetworkDetailDto> {
    return await this.networks.getNetwork(networkId, adminActor(req));
  }

  /** Name, description, default transport, default policy, MTU. */
  @Patch('networks/:networkId')
  @RequireScopes('interconnect:admin')
  @HttpCode(HttpStatus.OK)
  async updateNetwork(
    @Param('networkId', uuidPipe) networkId: string,
    @Body() dto: InterconnectNetworkUpdateDto,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectNetworkDetailDto> {
    return await this.networks.updateNetwork(networkId, dto, adminActor(req));
  }

  /** Deletes the network (members leave, peerings are revoked). */
  @Delete('networks/:networkId')
  @RequireScopes('interconnect:admin')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteNetwork(@Param('networkId', uuidPipe) networkId: string, @Req() req?: RequestWithUser): Promise<void> {
    await this.networks.deleteNetwork(networkId, adminActor(req));
  }

  /** Change history of the network (newest first). */
  @Get('networks/:networkId/history')
  @RequireScopes('interconnect:admin')
  async listHistory(
    @Param('networkId', uuidPipe) networkId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectChangeDto[]> {
    return await this.history.listHistory(networkId, adminActor(req));
  }
}
