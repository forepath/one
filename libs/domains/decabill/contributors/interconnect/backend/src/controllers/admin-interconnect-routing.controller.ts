import type { RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, UserRole, UsersRoles } from '@forepath/shared/backend/util-access';
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Put, Req } from '@nestjs/common';

import { uuidPipe } from '../constants/interconnect-routes.constants';
import { type InterconnectPolicyDto, InterconnectPolicyReplaceDto } from '../dto/interconnect-policy.dto';
import {
  InterconnectBgpPeerCreateDto,
  type InterconnectBgpPeerDto,
  InterconnectBgpPeerUpdateDto,
  type InterconnectRoutingDto,
  InterconnectRoutingUpdateDto,
} from '../dto/interconnect-routing.dto';
import { InterconnectBgpPeersService } from '../services/networks/interconnect-bgp-peers.service';
import { InterconnectPolicyService } from '../services/networks/interconnect-policy.service';
import { InterconnectRoutingService } from '../services/networks/interconnect-routing.service';
import { adminActor } from '../utils/interconnect-actors.utils';

/** Traffic rules and routing of networks, for administrators and managers (`interconnect:admin`, always writable). */
@Controller('admin/billing/contributor/addon/interconnect')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
export class AdminInterconnectRoutingController {
  constructor(
    private readonly policy: InterconnectPolicyService,
    private readonly routing: InterconnectRoutingService,
    private readonly bgpPeers: InterconnectBgpPeersService,
  ) {}

  /** Ordered traffic policy and default policy. */
  @Get('networks/:networkId/policy')
  @RequireScopes('interconnect:admin')
  async getPolicy(
    @Param('networkId', uuidPipe) networkId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectPolicyDto> {
    return await this.policy.getPolicy(networkId, adminActor(req));
  }

  /** Replaces the ordered traffic policy. */
  @Put('networks/:networkId/policy')
  @RequireScopes('interconnect:admin')
  @HttpCode(HttpStatus.OK)
  async replacePolicy(
    @Param('networkId', uuidPipe) networkId: string,
    @Body() dto: InterconnectPolicyReplaceDto,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectPolicyDto> {
    return await this.policy.replacePolicy(networkId, dto, adminActor(req));
  }

  /** Routing mode, ASN, OSPF area, BFD and BGP neighbors. */
  @Get('networks/:networkId/routing')
  @RequireScopes('interconnect:admin')
  async getRouting(
    @Param('networkId', uuidPipe) networkId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectRoutingDto> {
    return await this.routing.getRouting(networkId, adminActor(req));
  }

  /** Static or dynamic routing (OSPF on the mesh, FRR installed on demand), OSPF area, BFD. */
  @Put('networks/:networkId/routing')
  @RequireScopes('interconnect:admin')
  @HttpCode(HttpStatus.OK)
  async updateRouting(
    @Param('networkId', uuidPipe) networkId: string,
    @Body() dto: InterconnectRoutingUpdateDto,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectRoutingDto> {
    return await this.routing.updateRouting(networkId, dto, adminActor(req));
  }

  /** Adds a BGP neighbor to a gateway (password transit only). */
  @Post('networks/:networkId/routing/bgp-peers')
  @RequireScopes('interconnect:admin')
  @HttpCode(HttpStatus.CREATED)
  async createBgpPeer(
    @Param('networkId', uuidPipe) networkId: string,
    @Body() dto: InterconnectBgpPeerCreateDto,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectBgpPeerDto> {
    return await this.bgpPeers.createBgpPeer(networkId, dto, adminActor(req));
  }

  /** Changes BFD, description or the password of a BGP neighbor. */
  @Patch('networks/:networkId/routing/bgp-peers/:peerId')
  @RequireScopes('interconnect:admin')
  @HttpCode(HttpStatus.OK)
  async updateBgpPeer(
    @Param('networkId', uuidPipe) networkId: string,
    @Param('peerId', uuidPipe) peerId: string,
    @Body() dto: InterconnectBgpPeerUpdateDto,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectBgpPeerDto> {
    return await this.bgpPeers.updateBgpPeer(networkId, peerId, dto, adminActor(req));
  }

  /** Removes a BGP neighbor. */
  @Delete('networks/:networkId/routing/bgp-peers/:peerId')
  @RequireScopes('interconnect:admin')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteBgpPeer(
    @Param('networkId', uuidPipe) networkId: string,
    @Param('peerId', uuidPipe) peerId: string,
    @Req() req?: RequestWithUser,
  ): Promise<void> {
    await this.bgpPeers.deleteBgpPeer(networkId, peerId, adminActor(req));
  }
}
