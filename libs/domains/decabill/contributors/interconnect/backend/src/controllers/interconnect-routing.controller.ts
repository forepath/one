import type { RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, SignedIn } from '@forepath/shared/backend/util-access';
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Put, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';

import { INTERCONNECT_WRITE_THROTTLE, uuidPipe } from '../constants/interconnect-routes.constants';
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
import { customerActor } from '../utils/interconnect-actors.utils';

/** Traffic rules and routing of networks, for customers. They only read when an add-on of theirs says so. */
@SignedIn()
@Controller('contributor/addon/interconnect')
export class InterconnectRoutingController {
  constructor(
    private readonly policy: InterconnectPolicyService,
    private readonly routing: InterconnectRoutingService,
    private readonly bgpPeers: InterconnectBgpPeersService,
  ) {}

  /** Ordered traffic policy and default policy. */
  @RequireScopes('interconnect:read')
  @Get('networks/:networkId/policy')
  async getPolicy(
    @Param('networkId', uuidPipe) networkId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectPolicyDto> {
    return await this.policy.getPolicy(networkId, customerActor(req));
  }

  /** Replaces the ordered traffic policy. */
  @RequireScopes('interconnect:write')
  @Throttle(INTERCONNECT_WRITE_THROTTLE)
  @Put('networks/:networkId/policy')
  @HttpCode(HttpStatus.OK)
  async replacePolicy(
    @Param('networkId', uuidPipe) networkId: string,
    @Body() dto: InterconnectPolicyReplaceDto,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectPolicyDto> {
    return await this.policy.replacePolicy(networkId, dto, customerActor(req));
  }

  /** Routing mode, ASN, OSPF area, BFD and BGP neighbors. */
  @RequireScopes('interconnect:read')
  @Get('networks/:networkId/routing')
  async getRouting(
    @Param('networkId', uuidPipe) networkId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectRoutingDto> {
    return await this.routing.getRouting(networkId, customerActor(req));
  }

  /** Static or dynamic routing (OSPF on the mesh, FRR installed on demand), OSPF area, BFD. */
  @RequireScopes('interconnect:write')
  @Throttle(INTERCONNECT_WRITE_THROTTLE)
  @Put('networks/:networkId/routing')
  @HttpCode(HttpStatus.OK)
  async updateRouting(
    @Param('networkId', uuidPipe) networkId: string,
    @Body() dto: InterconnectRoutingUpdateDto,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectRoutingDto> {
    return await this.routing.updateRouting(networkId, dto, customerActor(req));
  }

  /** Adds a BGP neighbor to a gateway (password transit only). */
  @RequireScopes('interconnect:write')
  @Throttle(INTERCONNECT_WRITE_THROTTLE)
  @Post('networks/:networkId/routing/bgp-peers')
  @HttpCode(HttpStatus.CREATED)
  async createBgpPeer(
    @Param('networkId', uuidPipe) networkId: string,
    @Body() dto: InterconnectBgpPeerCreateDto,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectBgpPeerDto> {
    return await this.bgpPeers.createBgpPeer(networkId, dto, customerActor(req));
  }

  /** Changes BFD, description or the password of a BGP neighbor. */
  @RequireScopes('interconnect:write')
  @Throttle(INTERCONNECT_WRITE_THROTTLE)
  @Patch('networks/:networkId/routing/bgp-peers/:peerId')
  @HttpCode(HttpStatus.OK)
  async updateBgpPeer(
    @Param('networkId', uuidPipe) networkId: string,
    @Param('peerId', uuidPipe) peerId: string,
    @Body() dto: InterconnectBgpPeerUpdateDto,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectBgpPeerDto> {
    return await this.bgpPeers.updateBgpPeer(networkId, peerId, dto, customerActor(req));
  }

  /** Removes a BGP neighbor. */
  @RequireScopes('interconnect:write')
  @Throttle(INTERCONNECT_WRITE_THROTTLE)
  @Delete('networks/:networkId/routing/bgp-peers/:peerId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteBgpPeer(
    @Param('networkId', uuidPipe) networkId: string,
    @Param('peerId', uuidPipe) peerId: string,
    @Req() req?: RequestWithUser,
  ): Promise<void> {
    await this.bgpPeers.deleteBgpPeer(networkId, peerId, customerActor(req));
  }
}
