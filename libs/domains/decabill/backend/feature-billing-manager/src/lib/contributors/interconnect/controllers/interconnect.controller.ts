import { getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, SignedIn } from '@forepath/identity/backend';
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
  Patch,
  Post,
  Put,
  Req,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';

import {
  InterconnectBgpPeerCreateDto,
  InterconnectBgpPeerUpdateDto,
  InterconnectExternalMemberCreateDto,
  InterconnectLinkUpdateDto,
  InterconnectMemberUpdateDto,
  InterconnectNetworkCreateDto,
  InterconnectNetworkUpdateDto,
  InterconnectPeeringAcceptDto,
  InterconnectPeeringCreateDto,
  InterconnectPeeringUpdateDto,
  InterconnectPolicyReplaceDto,
  InterconnectPskRotateDto,
  InterconnectRoutingUpdateDto,
  InterconnectServerMemberCreateDto,
  InterconnectSubnetCreateDto,
  InterconnectSubnetUpdateDto,
  type InterconnectBgpPeerDto,
  type InterconnectChangeDto,
  type InterconnectExternalConfigDto,
  type InterconnectExternalMemberResultDto,
  type InterconnectJoinableServiceDto,
  type InterconnectLinkDto,
  type InterconnectLinkEndpointCandidatesDto,
  type InterconnectMemberDto,
  type InterconnectNetworkDetailDto,
  type InterconnectNetworkListDto,
  type InterconnectPeeringDto,
  type InterconnectPeeringInvitationDto,
  type InterconnectPolicyDto,
  type InterconnectRoutingDto,
  type InterconnectSubnetDto,
} from '../dto/interconnect.dto';
import type { InterconnectSummaryPrivateNetwork } from '../entities/interconnect-summary.entity';
import type { InterconnectAccessOptions } from '../services/interconnect-access.service';
import { InterconnectNetworksService } from '../services/interconnect-networks.service';
import { InterconnectPeeringsService } from '../services/interconnect-peerings.service';

/** Customer writes change servers in the background (each a commit-confirm host change): Network Manager limit. */
export const INTERCONNECT_WRITE_THROTTLE = { default: { limit: 30, ttl: 60_000 } };

/**
 * Interconnect networks of the caller (`interconnect:read` / `interconnect:write`; customers are read-only when an
 * Interconnect add-on of theirs says so). Changes are audited as `interconnect.<resource>.<action>` and published as
 * `addon.action_performed`; host work runs in the background through the Network Manager pipeline.
 */
@SignedIn()
@Controller('contributor/addon/interconnect')
export class InterconnectController {
  constructor(
    private readonly networks: InterconnectNetworksService,
    private readonly peerings: InterconnectPeeringsService,
  ) {}

  /** Networks of the caller with counts, read-only flag and limits. */
  @RequireScopes('interconnect:read')
  @Get('networks')
  async listNetworks(@Req() req?: RequestWithUser): Promise<InterconnectNetworkListDto> {
    return await this.networks.listNetworks(customerOptions(req));
  }

  /** Own services that can join a network (Interconnect active, server created) with their memberships. */
  @RequireScopes('interconnect:read')
  @Get('services')
  async listJoinableServices(@Req() req?: RequestWithUser): Promise<InterconnectJoinableServiceDto[]> {
    const options = customerOptions(req);

    return await this.networks.listJoinableServices(options.userId as string, options);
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
    return await this.networks.createNetwork(dto, customerOptions(req));
  }

  /** A network with its members, links and subnets. */
  @RequireScopes('interconnect:read')
  @Get('networks/:networkId')
  async getNetwork(
    @Param('networkId', new ParseUUIDPipe({ version: '4' })) networkId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectNetworkDetailDto> {
    return await this.networks.getNetwork(networkId, customerOptions(req));
  }

  /** Name, description, default transport, default policy, MTU. */
  @RequireScopes('interconnect:write')
  @Throttle(INTERCONNECT_WRITE_THROTTLE)
  @Patch('networks/:networkId')
  @HttpCode(HttpStatus.OK)
  async updateNetwork(
    @Param('networkId', new ParseUUIDPipe({ version: '4' })) networkId: string,
    @Body() dto: InterconnectNetworkUpdateDto,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectNetworkDetailDto> {
    return await this.networks.updateNetwork(networkId, dto, customerOptions(req));
  }

  /** Deletes the network (members leave, peerings are revoked). */
  @RequireScopes('interconnect:write')
  @Throttle(INTERCONNECT_WRITE_THROTTLE)
  @Delete('networks/:networkId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteNetwork(
    @Param('networkId', new ParseUUIDPipe({ version: '4' })) networkId: string,
    @Req() req?: RequestWithUser,
  ): Promise<void> {
    await this.networks.deleteNetwork(networkId, customerOptions(req));
  }

  /** Adds an own service with Interconnect active (joins in the background). */
  @RequireScopes('interconnect:write')
  @Throttle(INTERCONNECT_WRITE_THROTTLE)
  @Post('networks/:networkId/members/servers')
  @HttpCode(HttpStatus.CREATED)
  async addServerMember(
    @Param('networkId', new ParseUUIDPipe({ version: '4' })) networkId: string,
    @Body() dto: InterconnectServerMemberCreateDto,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectMemberDto> {
    return await this.networks.addServerMember(networkId, dto, customerOptions(req));
  }

  /** Adds an external WireGuard device by its public key; returns its configuration parts (no private key). */
  @RequireScopes('interconnect:write')
  @Throttle(INTERCONNECT_WRITE_THROTTLE)
  @Post('networks/:networkId/members/external')
  @HttpCode(HttpStatus.CREATED)
  async addExternalMember(
    @Param('networkId', new ParseUUIDPipe({ version: '4' })) networkId: string,
    @Body() dto: InterconnectExternalMemberCreateDto,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectExternalMemberResultDto> {
    return await this.networks.addExternalMember(networkId, dto, customerOptions(req));
  }

  /** Renames a member or changes its role (member, hub, gateway). */
  @RequireScopes('interconnect:write')
  @Throttle(INTERCONNECT_WRITE_THROTTLE)
  @Patch('networks/:networkId/members/:memberId')
  @HttpCode(HttpStatus.OK)
  async updateMember(
    @Param('networkId', new ParseUUIDPipe({ version: '4' })) networkId: string,
    @Param('memberId', new ParseUUIDPipe({ version: '4' })) memberId: string,
    @Body() dto: InterconnectMemberUpdateDto,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectMemberDto> {
    return await this.networks.updateMember(networkId, memberId, dto, customerOptions(req));
  }

  /** Removes a member (its links go; peerings of a gateway are revoked). */
  @RequireScopes('interconnect:write')
  @Throttle(INTERCONNECT_WRITE_THROTTLE)
  @Delete('networks/:networkId/members/:memberId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeMember(
    @Param('networkId', new ParseUUIDPipe({ version: '4' })) networkId: string,
    @Param('memberId', new ParseUUIDPipe({ version: '4' })) memberId: string,
    @Req() req?: RequestWithUser,
  ): Promise<void> {
    await this.networks.removeMember(networkId, memberId, customerOptions(req));
  }

  /** Private subnets the Network Manager detected on the member's server. */
  @RequireScopes('interconnect:read')
  @Get('networks/:networkId/members/:memberId/subnet-candidates')
  async listSubnetCandidates(
    @Param('networkId', new ParseUUIDPipe({ version: '4' })) networkId: string,
    @Param('memberId', new ParseUUIDPipe({ version: '4' })) memberId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectSummaryPrivateNetwork[]> {
    return await this.networks.listSubnetCandidates(networkId, memberId, customerOptions(req));
  }

  /** Configuration parts of an external device (never a private key). */
  @RequireScopes('interconnect:read')
  @Get('networks/:networkId/external-members/:memberId/config')
  async getExternalConfig(
    @Param('networkId', new ParseUUIDPipe({ version: '4' })) networkId: string,
    @Param('memberId', new ParseUUIDPipe({ version: '4' })) memberId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectExternalConfigDto> {
    return await this.networks.getExternalConfig(networkId, memberId, customerOptions(req));
  }

  /** Links with transport, underlay, health and counters. */
  @RequireScopes('interconnect:read')
  @Get('networks/:networkId/links')
  async listLinks(
    @Param('networkId', new ParseUUIDPipe({ version: '4' })) networkId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectLinkDto[]> {
    return await this.networks.listLinks(networkId, customerOptions(req));
  }

  /** Underlay addresses each end of the link can be pinned to (cached host state). */
  @RequireScopes('interconnect:read')
  @Get('networks/:networkId/links/:linkId/endpoint-candidates')
  async listEndpointCandidates(
    @Param('networkId', new ParseUUIDPipe({ version: '4' })) networkId: string,
    @Param('linkId', new ParseUUIDPipe({ version: '4' })) linkId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectLinkEndpointCandidatesDto> {
    return await this.networks.listEndpointCandidates(networkId, linkId, customerOptions(req));
  }

  /** Pins transport / underlay / endpoints of a link or toggles its pre-shared key. */
  @RequireScopes('interconnect:write')
  @Throttle(INTERCONNECT_WRITE_THROTTLE)
  @Patch('networks/:networkId/links/:linkId')
  @HttpCode(HttpStatus.OK)
  async updateLink(
    @Param('networkId', new ParseUUIDPipe({ version: '4' })) networkId: string,
    @Param('linkId', new ParseUUIDPipe({ version: '4' })) linkId: string,
    @Body() dto: InterconnectLinkUpdateDto,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectLinkDto> {
    return await this.networks.updateLink(networkId, linkId, dto, customerOptions(req));
  }

  /** New pre-shared key for both ends (transit only, never stored). */
  @RequireScopes('interconnect:write')
  @Throttle(INTERCONNECT_WRITE_THROTTLE)
  @Post('networks/:networkId/links/:linkId/psk/rotate')
  @HttpCode(HttpStatus.OK)
  async rotatePsk(
    @Param('networkId', new ParseUUIDPipe({ version: '4' })) networkId: string,
    @Param('linkId', new ParseUUIDPipe({ version: '4' })) linkId: string,
    @Body() dto: InterconnectPskRotateDto,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectLinkDto> {
    return await this.networks.rotatePsk(networkId, linkId, dto, customerOptions(req));
  }

  /** Subnets announced by gateways and external devices. */
  @RequireScopes('interconnect:read')
  @Get('networks/:networkId/subnets')
  async listSubnets(
    @Param('networkId', new ParseUUIDPipe({ version: '4' })) networkId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectSubnetDto[]> {
    return await this.networks.listSubnets(networkId, customerOptions(req));
  }

  /** Announces a subnet behind a gateway (manual or detected). */
  @RequireScopes('interconnect:write')
  @Throttle(INTERCONNECT_WRITE_THROTTLE)
  @Post('networks/:networkId/subnets')
  @HttpCode(HttpStatus.CREATED)
  async createSubnet(
    @Param('networkId', new ParseUUIDPipe({ version: '4' })) networkId: string,
    @Body() dto: InterconnectSubnetCreateDto,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectSubnetDto> {
    return await this.networks.createSubnet(networkId, dto, customerOptions(req));
  }

  /** Changes the route metric of a subnet. */
  @RequireScopes('interconnect:write')
  @Throttle(INTERCONNECT_WRITE_THROTTLE)
  @Patch('networks/:networkId/subnets/:subnetId')
  @HttpCode(HttpStatus.OK)
  async updateSubnet(
    @Param('networkId', new ParseUUIDPipe({ version: '4' })) networkId: string,
    @Param('subnetId', new ParseUUIDPipe({ version: '4' })) subnetId: string,
    @Body() dto: InterconnectSubnetUpdateDto,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectSubnetDto> {
    return await this.networks.updateSubnet(networkId, subnetId, dto, customerOptions(req));
  }

  /** Withdraws a subnet. */
  @RequireScopes('interconnect:write')
  @Throttle(INTERCONNECT_WRITE_THROTTLE)
  @Delete('networks/:networkId/subnets/:subnetId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteSubnet(
    @Param('networkId', new ParseUUIDPipe({ version: '4' })) networkId: string,
    @Param('subnetId', new ParseUUIDPipe({ version: '4' })) subnetId: string,
    @Req() req?: RequestWithUser,
  ): Promise<void> {
    await this.networks.deleteSubnet(networkId, subnetId, customerOptions(req));
  }

  /** Ordered traffic policy and default policy. */
  @RequireScopes('interconnect:read')
  @Get('networks/:networkId/policy')
  async getPolicy(
    @Param('networkId', new ParseUUIDPipe({ version: '4' })) networkId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectPolicyDto> {
    return await this.networks.getPolicy(networkId, customerOptions(req));
  }

  /** Replaces the ordered traffic policy. */
  @RequireScopes('interconnect:write')
  @Throttle(INTERCONNECT_WRITE_THROTTLE)
  @Put('networks/:networkId/policy')
  @HttpCode(HttpStatus.OK)
  async replacePolicy(
    @Param('networkId', new ParseUUIDPipe({ version: '4' })) networkId: string,
    @Body() dto: InterconnectPolicyReplaceDto,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectPolicyDto> {
    return await this.networks.replacePolicy(networkId, dto, customerOptions(req));
  }

  /** Routing mode, ASN, OSPF area, BFD and BGP neighbors. */
  @RequireScopes('interconnect:read')
  @Get('networks/:networkId/routing')
  async getRouting(
    @Param('networkId', new ParseUUIDPipe({ version: '4' })) networkId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectRoutingDto> {
    return await this.networks.getRouting(networkId, customerOptions(req));
  }

  /** Static or dynamic routing (OSPF on the mesh, FRR installed on demand), OSPF area, BFD. */
  @RequireScopes('interconnect:write')
  @Throttle(INTERCONNECT_WRITE_THROTTLE)
  @Put('networks/:networkId/routing')
  @HttpCode(HttpStatus.OK)
  async updateRouting(
    @Param('networkId', new ParseUUIDPipe({ version: '4' })) networkId: string,
    @Body() dto: InterconnectRoutingUpdateDto,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectRoutingDto> {
    return await this.networks.updateRouting(networkId, dto, customerOptions(req));
  }

  /** Adds a BGP neighbor to a gateway (password transit only). */
  @RequireScopes('interconnect:write')
  @Throttle(INTERCONNECT_WRITE_THROTTLE)
  @Post('networks/:networkId/routing/bgp-peers')
  @HttpCode(HttpStatus.CREATED)
  async createBgpPeer(
    @Param('networkId', new ParseUUIDPipe({ version: '4' })) networkId: string,
    @Body() dto: InterconnectBgpPeerCreateDto,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectBgpPeerDto> {
    return await this.networks.createBgpPeer(networkId, dto, customerOptions(req));
  }

  /** Changes BFD, description or the password of a BGP neighbor. */
  @RequireScopes('interconnect:write')
  @Throttle(INTERCONNECT_WRITE_THROTTLE)
  @Patch('networks/:networkId/routing/bgp-peers/:peerId')
  @HttpCode(HttpStatus.OK)
  async updateBgpPeer(
    @Param('networkId', new ParseUUIDPipe({ version: '4' })) networkId: string,
    @Param('peerId', new ParseUUIDPipe({ version: '4' })) peerId: string,
    @Body() dto: InterconnectBgpPeerUpdateDto,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectBgpPeerDto> {
    return await this.networks.updateBgpPeer(networkId, peerId, dto, customerOptions(req));
  }

  /** Removes a BGP neighbor. */
  @RequireScopes('interconnect:write')
  @Throttle(INTERCONNECT_WRITE_THROTTLE)
  @Delete('networks/:networkId/routing/bgp-peers/:peerId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteBgpPeer(
    @Param('networkId', new ParseUUIDPipe({ version: '4' })) networkId: string,
    @Param('peerId', new ParseUUIDPipe({ version: '4' })) peerId: string,
    @Req() req?: RequestWithUser,
  ): Promise<void> {
    await this.networks.deleteBgpPeer(networkId, peerId, customerOptions(req));
  }

  /** Peerings of the network (the other side: network name and prefixes only). */
  @RequireScopes('interconnect:read')
  @Get('networks/:networkId/peerings')
  async listPeerings(
    @Param('networkId', new ParseUUIDPipe({ version: '4' })) networkId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectPeeringDto[]> {
    return await this.peerings.listPeerings(networkId, customerOptions(req));
  }

  /** Creates a single-use, expiring invitation (the token is shown once). */
  @RequireScopes('interconnect:write')
  @Throttle(INTERCONNECT_WRITE_THROTTLE)
  @Post('networks/:networkId/peerings')
  @HttpCode(HttpStatus.CREATED)
  async createPeering(
    @Param('networkId', new ParseUUIDPipe({ version: '4' })) networkId: string,
    @Body() dto: InterconnectPeeringCreateDto,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectPeeringInvitationDto> {
    return await this.peerings.createInvitation(networkId, dto, customerOptions(req));
  }

  /** Changes the prefixes this side shares (extensions of an accepted peering wait for the other side). */
  @RequireScopes('interconnect:write')
  @Throttle(INTERCONNECT_WRITE_THROTTLE)
  @Put('networks/:networkId/peerings/:peeringId')
  @HttpCode(HttpStatus.OK)
  async updatePeering(
    @Param('networkId', new ParseUUIDPipe({ version: '4' })) networkId: string,
    @Param('peeringId', new ParseUUIDPipe({ version: '4' })) peeringId: string,
    @Body() dto: InterconnectPeeringUpdateDto,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectPeeringDto> {
    return await this.peerings.updatePrefixes(networkId, peeringId, dto, customerOptions(req));
  }

  /** Confirms the other side's prefix proposal (it becomes effective). */
  @RequireScopes('interconnect:write')
  @Throttle(INTERCONNECT_WRITE_THROTTLE)
  @Post('networks/:networkId/peerings/:peeringId/confirm-prefixes')
  @HttpCode(HttpStatus.OK)
  async confirmPeeringPrefixes(
    @Param('networkId', new ParseUUIDPipe({ version: '4' })) networkId: string,
    @Param('peeringId', new ParseUUIDPipe({ version: '4' })) peeringId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectPeeringDto> {
    return await this.peerings.confirmPrefixes(networkId, peeringId, customerOptions(req));
  }

  /** Rejects the other side's prefix proposal (the effective prefixes stay). */
  @RequireScopes('interconnect:write')
  @Throttle(INTERCONNECT_WRITE_THROTTLE)
  @Post('networks/:networkId/peerings/:peeringId/reject-prefixes')
  @HttpCode(HttpStatus.OK)
  async rejectPeeringPrefixes(
    @Param('networkId', new ParseUUIDPipe({ version: '4' })) networkId: string,
    @Param('peeringId', new ParseUUIDPipe({ version: '4' })) peeringId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectPeeringDto> {
    return await this.peerings.rejectPrefixes(networkId, peeringId, customerOptions(req));
  }

  /** Revokes a peering (either side). */
  @RequireScopes('interconnect:write')
  @Throttle(INTERCONNECT_WRITE_THROTTLE)
  @Delete('networks/:networkId/peerings/:peeringId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async revokePeering(
    @Param('networkId', new ParseUUIDPipe({ version: '4' })) networkId: string,
    @Param('peeringId', new ParseUUIDPipe({ version: '4' })) peeringId: string,
    @Req() req?: RequestWithUser,
  ): Promise<void> {
    await this.peerings.revoke(networkId, peeringId, customerOptions(req));
  }

  /** Accepts an invitation with an own network and gateway. */
  @RequireScopes('interconnect:write')
  @Throttle(INTERCONNECT_WRITE_THROTTLE)
  @Post('peerings/accept')
  @HttpCode(HttpStatus.OK)
  async acceptPeering(
    @Body() dto: InterconnectPeeringAcceptDto,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectPeeringDto> {
    return await this.peerings.accept(dto, customerOptions(req));
  }

  /** Change history of the network (newest first). */
  @RequireScopes('interconnect:read')
  @Get('networks/:networkId/history')
  async listHistory(
    @Param('networkId', new ParseUUIDPipe({ version: '4' })) networkId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectChangeDto[]> {
    return await this.networks.listHistory(networkId, customerOptions(req));
  }
}

function customerOptions(req?: RequestWithUser): InterconnectAccessOptions {
  const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

  if (!userInfo.userId) {
    throw new BadRequestException('User not authenticated');
  }

  return { userId: userInfo.userId, actorUserId: userInfo.userId };
}
