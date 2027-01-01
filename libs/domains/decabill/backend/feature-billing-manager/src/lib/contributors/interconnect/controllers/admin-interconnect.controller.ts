import { ensureAdmin, getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, UserRole, UsersRoles } from '@forepath/identity/backend';
import {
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
  Query,
  Req,
} from '@nestjs/common';

import {
  InterconnectAdminJoinableServicesQueryDto,
  InterconnectAdminNetworkQueryDto,
  InterconnectBgpPeerCreateDto,
  InterconnectBgpPeerUpdateDto,
  InterconnectExternalMemberCreateDto,
  InterconnectLinkUpdateDto,
  InterconnectMemberUpdateDto,
  InterconnectNetworkUpdateDto,
  InterconnectPeeringCreateDto,
  InterconnectPeeringUpdateDto,
  InterconnectPolicyReplaceDto,
  InterconnectPskRotateDto,
  InterconnectRoutingUpdateDto,
  InterconnectServerMemberCreateDto,
  InterconnectSubnetCreateDto,
  InterconnectSubnetUpdateDto,
  type InterconnectAdminNetworkListDto,
  type InterconnectBgpPeerDto,
  type InterconnectChangeDto,
  type InterconnectExternalConfigDto,
  type InterconnectExternalMemberResultDto,
  type InterconnectJoinableServiceDto,
  type InterconnectLinkDto,
  type InterconnectLinkEndpointCandidatesDto,
  type InterconnectMemberDto,
  type InterconnectNetworkDetailDto,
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

/** Interconnect networks of every customer for admins and managers (`interconnect:admin`; always writable). */
@Controller('admin/billing/contributor/addon/interconnect')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
export class AdminInterconnectController {
  constructor(
    private readonly networks: InterconnectNetworksService,
    private readonly peerings: InterconnectPeeringsService,
  ) {}

  /** Networks of every customer (owner, search, paging). */
  @Get('networks')
  @RequireScopes('interconnect:admin')
  async listNetworks(
    @Query() query: InterconnectAdminNetworkQueryDto,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectAdminNetworkListDto> {
    adminOptions(req);

    return await this.networks.listAdminNetworks(query);
  }

  /** Services of a customer (`userId`, the network owner) that can join a network, with their memberships. */
  @Get('services')
  @RequireScopes('interconnect:admin')
  async listJoinableServices(
    @Query() query: InterconnectAdminJoinableServicesQueryDto,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectJoinableServiceDto[]> {
    return await this.networks.listJoinableServices(query.userId, adminOptions(req));
  }

  /** A network with its members, links and subnets. */
  @Get('networks/:networkId')
  @RequireScopes('interconnect:admin')
  async getNetwork(
    @Param('networkId', new ParseUUIDPipe({ version: '4' })) networkId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectNetworkDetailDto> {
    return await this.networks.getNetwork(networkId, adminOptions(req));
  }

  /** Name, description, default transport, default policy, MTU. */
  @Patch('networks/:networkId')
  @RequireScopes('interconnect:admin')
  @HttpCode(HttpStatus.OK)
  async updateNetwork(
    @Param('networkId', new ParseUUIDPipe({ version: '4' })) networkId: string,
    @Body() dto: InterconnectNetworkUpdateDto,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectNetworkDetailDto> {
    return await this.networks.updateNetwork(networkId, dto, adminOptions(req));
  }

  /** Deletes the network (members leave, peerings are revoked). */
  @Delete('networks/:networkId')
  @RequireScopes('interconnect:admin')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteNetwork(
    @Param('networkId', new ParseUUIDPipe({ version: '4' })) networkId: string,
    @Req() req?: RequestWithUser,
  ): Promise<void> {
    await this.networks.deleteNetwork(networkId, adminOptions(req));
  }

  /** Adds an own service with Interconnect active (joins in the background). */
  @Post('networks/:networkId/members/servers')
  @RequireScopes('interconnect:admin')
  @HttpCode(HttpStatus.CREATED)
  async addServerMember(
    @Param('networkId', new ParseUUIDPipe({ version: '4' })) networkId: string,
    @Body() dto: InterconnectServerMemberCreateDto,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectMemberDto> {
    return await this.networks.addServerMember(networkId, dto, adminOptions(req));
  }

  /** Adds an external WireGuard device by its public key; returns its configuration parts (no private key). */
  @Post('networks/:networkId/members/external')
  @RequireScopes('interconnect:admin')
  @HttpCode(HttpStatus.CREATED)
  async addExternalMember(
    @Param('networkId', new ParseUUIDPipe({ version: '4' })) networkId: string,
    @Body() dto: InterconnectExternalMemberCreateDto,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectExternalMemberResultDto> {
    return await this.networks.addExternalMember(networkId, dto, adminOptions(req));
  }

  /** Renames a member or changes its role (member, hub, gateway). */
  @Patch('networks/:networkId/members/:memberId')
  @RequireScopes('interconnect:admin')
  @HttpCode(HttpStatus.OK)
  async updateMember(
    @Param('networkId', new ParseUUIDPipe({ version: '4' })) networkId: string,
    @Param('memberId', new ParseUUIDPipe({ version: '4' })) memberId: string,
    @Body() dto: InterconnectMemberUpdateDto,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectMemberDto> {
    return await this.networks.updateMember(networkId, memberId, dto, adminOptions(req));
  }

  /** Removes a member (its links go; peerings of a gateway are revoked). */
  @Delete('networks/:networkId/members/:memberId')
  @RequireScopes('interconnect:admin')
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeMember(
    @Param('networkId', new ParseUUIDPipe({ version: '4' })) networkId: string,
    @Param('memberId', new ParseUUIDPipe({ version: '4' })) memberId: string,
    @Req() req?: RequestWithUser,
  ): Promise<void> {
    await this.networks.removeMember(networkId, memberId, adminOptions(req));
  }

  /** Private subnets the Network Manager detected on the member's server. */
  @Get('networks/:networkId/members/:memberId/subnet-candidates')
  @RequireScopes('interconnect:admin')
  async listSubnetCandidates(
    @Param('networkId', new ParseUUIDPipe({ version: '4' })) networkId: string,
    @Param('memberId', new ParseUUIDPipe({ version: '4' })) memberId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectSummaryPrivateNetwork[]> {
    return await this.networks.listSubnetCandidates(networkId, memberId, adminOptions(req));
  }

  /** Configuration parts of an external device (never a private key). */
  @Get('networks/:networkId/external-members/:memberId/config')
  @RequireScopes('interconnect:admin')
  async getExternalConfig(
    @Param('networkId', new ParseUUIDPipe({ version: '4' })) networkId: string,
    @Param('memberId', new ParseUUIDPipe({ version: '4' })) memberId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectExternalConfigDto> {
    return await this.networks.getExternalConfig(networkId, memberId, adminOptions(req));
  }

  /** Links with transport, underlay, health and counters. */
  @Get('networks/:networkId/links')
  @RequireScopes('interconnect:admin')
  async listLinks(
    @Param('networkId', new ParseUUIDPipe({ version: '4' })) networkId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectLinkDto[]> {
    return await this.networks.listLinks(networkId, adminOptions(req));
  }

  /** Underlay addresses each end of the link can be pinned to (cached host state). */
  @Get('networks/:networkId/links/:linkId/endpoint-candidates')
  @RequireScopes('interconnect:admin')
  async listEndpointCandidates(
    @Param('networkId', new ParseUUIDPipe({ version: '4' })) networkId: string,
    @Param('linkId', new ParseUUIDPipe({ version: '4' })) linkId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectLinkEndpointCandidatesDto> {
    return await this.networks.listEndpointCandidates(networkId, linkId, adminOptions(req));
  }

  /** Pins transport / underlay / endpoints of a link or toggles its pre-shared key. */
  @Patch('networks/:networkId/links/:linkId')
  @RequireScopes('interconnect:admin')
  @HttpCode(HttpStatus.OK)
  async updateLink(
    @Param('networkId', new ParseUUIDPipe({ version: '4' })) networkId: string,
    @Param('linkId', new ParseUUIDPipe({ version: '4' })) linkId: string,
    @Body() dto: InterconnectLinkUpdateDto,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectLinkDto> {
    return await this.networks.updateLink(networkId, linkId, dto, adminOptions(req));
  }

  /** New pre-shared key for both ends (transit only, never stored). */
  @Post('networks/:networkId/links/:linkId/psk/rotate')
  @RequireScopes('interconnect:admin')
  @HttpCode(HttpStatus.OK)
  async rotatePsk(
    @Param('networkId', new ParseUUIDPipe({ version: '4' })) networkId: string,
    @Param('linkId', new ParseUUIDPipe({ version: '4' })) linkId: string,
    @Body() dto: InterconnectPskRotateDto,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectLinkDto> {
    return await this.networks.rotatePsk(networkId, linkId, dto, adminOptions(req));
  }

  /** Subnets announced by gateways and external devices. */
  @Get('networks/:networkId/subnets')
  @RequireScopes('interconnect:admin')
  async listSubnets(
    @Param('networkId', new ParseUUIDPipe({ version: '4' })) networkId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectSubnetDto[]> {
    return await this.networks.listSubnets(networkId, adminOptions(req));
  }

  /** Announces a subnet behind a gateway (manual or detected). */
  @Post('networks/:networkId/subnets')
  @RequireScopes('interconnect:admin')
  @HttpCode(HttpStatus.CREATED)
  async createSubnet(
    @Param('networkId', new ParseUUIDPipe({ version: '4' })) networkId: string,
    @Body() dto: InterconnectSubnetCreateDto,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectSubnetDto> {
    return await this.networks.createSubnet(networkId, dto, adminOptions(req));
  }

  /** Changes the route metric of a subnet. */
  @Patch('networks/:networkId/subnets/:subnetId')
  @RequireScopes('interconnect:admin')
  @HttpCode(HttpStatus.OK)
  async updateSubnet(
    @Param('networkId', new ParseUUIDPipe({ version: '4' })) networkId: string,
    @Param('subnetId', new ParseUUIDPipe({ version: '4' })) subnetId: string,
    @Body() dto: InterconnectSubnetUpdateDto,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectSubnetDto> {
    return await this.networks.updateSubnet(networkId, subnetId, dto, adminOptions(req));
  }

  /** Withdraws a subnet. */
  @Delete('networks/:networkId/subnets/:subnetId')
  @RequireScopes('interconnect:admin')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteSubnet(
    @Param('networkId', new ParseUUIDPipe({ version: '4' })) networkId: string,
    @Param('subnetId', new ParseUUIDPipe({ version: '4' })) subnetId: string,
    @Req() req?: RequestWithUser,
  ): Promise<void> {
    await this.networks.deleteSubnet(networkId, subnetId, adminOptions(req));
  }

  /** Ordered traffic policy and default policy. */
  @Get('networks/:networkId/policy')
  @RequireScopes('interconnect:admin')
  async getPolicy(
    @Param('networkId', new ParseUUIDPipe({ version: '4' })) networkId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectPolicyDto> {
    return await this.networks.getPolicy(networkId, adminOptions(req));
  }

  /** Replaces the ordered traffic policy. */
  @Put('networks/:networkId/policy')
  @RequireScopes('interconnect:admin')
  @HttpCode(HttpStatus.OK)
  async replacePolicy(
    @Param('networkId', new ParseUUIDPipe({ version: '4' })) networkId: string,
    @Body() dto: InterconnectPolicyReplaceDto,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectPolicyDto> {
    return await this.networks.replacePolicy(networkId, dto, adminOptions(req));
  }

  /** Routing mode, ASN, OSPF area, BFD and BGP neighbors. */
  @Get('networks/:networkId/routing')
  @RequireScopes('interconnect:admin')
  async getRouting(
    @Param('networkId', new ParseUUIDPipe({ version: '4' })) networkId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectRoutingDto> {
    return await this.networks.getRouting(networkId, adminOptions(req));
  }

  /** Static or dynamic routing (OSPF on the mesh, FRR installed on demand), OSPF area, BFD. */
  @Put('networks/:networkId/routing')
  @RequireScopes('interconnect:admin')
  @HttpCode(HttpStatus.OK)
  async updateRouting(
    @Param('networkId', new ParseUUIDPipe({ version: '4' })) networkId: string,
    @Body() dto: InterconnectRoutingUpdateDto,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectRoutingDto> {
    return await this.networks.updateRouting(networkId, dto, adminOptions(req));
  }

  /** Adds a BGP neighbor to a gateway (password transit only). */
  @Post('networks/:networkId/routing/bgp-peers')
  @RequireScopes('interconnect:admin')
  @HttpCode(HttpStatus.CREATED)
  async createBgpPeer(
    @Param('networkId', new ParseUUIDPipe({ version: '4' })) networkId: string,
    @Body() dto: InterconnectBgpPeerCreateDto,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectBgpPeerDto> {
    return await this.networks.createBgpPeer(networkId, dto, adminOptions(req));
  }

  /** Changes BFD, description or the password of a BGP neighbor. */
  @Patch('networks/:networkId/routing/bgp-peers/:peerId')
  @RequireScopes('interconnect:admin')
  @HttpCode(HttpStatus.OK)
  async updateBgpPeer(
    @Param('networkId', new ParseUUIDPipe({ version: '4' })) networkId: string,
    @Param('peerId', new ParseUUIDPipe({ version: '4' })) peerId: string,
    @Body() dto: InterconnectBgpPeerUpdateDto,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectBgpPeerDto> {
    return await this.networks.updateBgpPeer(networkId, peerId, dto, adminOptions(req));
  }

  /** Removes a BGP neighbor. */
  @Delete('networks/:networkId/routing/bgp-peers/:peerId')
  @RequireScopes('interconnect:admin')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteBgpPeer(
    @Param('networkId', new ParseUUIDPipe({ version: '4' })) networkId: string,
    @Param('peerId', new ParseUUIDPipe({ version: '4' })) peerId: string,
    @Req() req?: RequestWithUser,
  ): Promise<void> {
    await this.networks.deleteBgpPeer(networkId, peerId, adminOptions(req));
  }

  /** Peerings of the network (the other side: network name and prefixes only). */
  @Get('networks/:networkId/peerings')
  @RequireScopes('interconnect:admin')
  async listPeerings(
    @Param('networkId', new ParseUUIDPipe({ version: '4' })) networkId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectPeeringDto[]> {
    return await this.peerings.listPeerings(networkId, adminOptions(req));
  }

  /** Creates a single-use, expiring invitation (the token is shown once). */
  @Post('networks/:networkId/peerings')
  @RequireScopes('interconnect:admin')
  @HttpCode(HttpStatus.CREATED)
  async createPeering(
    @Param('networkId', new ParseUUIDPipe({ version: '4' })) networkId: string,
    @Body() dto: InterconnectPeeringCreateDto,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectPeeringInvitationDto> {
    return await this.peerings.createInvitation(networkId, dto, adminOptions(req));
  }

  /** Changes the prefixes this side shares (extensions of an accepted peering wait for the other side). */
  @Put('networks/:networkId/peerings/:peeringId')
  @RequireScopes('interconnect:admin')
  @HttpCode(HttpStatus.OK)
  async updatePeering(
    @Param('networkId', new ParseUUIDPipe({ version: '4' })) networkId: string,
    @Param('peeringId', new ParseUUIDPipe({ version: '4' })) peeringId: string,
    @Body() dto: InterconnectPeeringUpdateDto,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectPeeringDto> {
    return await this.peerings.updatePrefixes(networkId, peeringId, dto, adminOptions(req));
  }

  /** Confirms the other side's prefix proposal on behalf of this network (it becomes effective). */
  @Post('networks/:networkId/peerings/:peeringId/confirm-prefixes')
  @RequireScopes('interconnect:admin')
  @HttpCode(HttpStatus.OK)
  async confirmPeeringPrefixes(
    @Param('networkId', new ParseUUIDPipe({ version: '4' })) networkId: string,
    @Param('peeringId', new ParseUUIDPipe({ version: '4' })) peeringId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectPeeringDto> {
    return await this.peerings.confirmPrefixes(networkId, peeringId, adminOptions(req));
  }

  /** Rejects the other side's prefix proposal on behalf of this network. */
  @Post('networks/:networkId/peerings/:peeringId/reject-prefixes')
  @RequireScopes('interconnect:admin')
  @HttpCode(HttpStatus.OK)
  async rejectPeeringPrefixes(
    @Param('networkId', new ParseUUIDPipe({ version: '4' })) networkId: string,
    @Param('peeringId', new ParseUUIDPipe({ version: '4' })) peeringId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectPeeringDto> {
    return await this.peerings.rejectPrefixes(networkId, peeringId, adminOptions(req));
  }

  /** Revokes a peering (either side). */
  @Delete('networks/:networkId/peerings/:peeringId')
  @RequireScopes('interconnect:admin')
  @HttpCode(HttpStatus.NO_CONTENT)
  async revokePeering(
    @Param('networkId', new ParseUUIDPipe({ version: '4' })) networkId: string,
    @Param('peeringId', new ParseUUIDPipe({ version: '4' })) peeringId: string,
    @Req() req?: RequestWithUser,
  ): Promise<void> {
    await this.peerings.revoke(networkId, peeringId, adminOptions(req));
  }

  /** Change history of the network (newest first). */
  @Get('networks/:networkId/history')
  @RequireScopes('interconnect:admin')
  async listHistory(
    @Param('networkId', new ParseUUIDPipe({ version: '4' })) networkId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectChangeDto[]> {
    return await this.networks.listHistory(networkId, adminOptions(req));
  }
}

function adminOptions(req?: RequestWithUser): InterconnectAccessOptions {
  const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

  ensureAdmin(userInfo);

  return { asAdmin: true, ...(userInfo.userId ? { actorUserId: userInfo.userId } : {}) };
}
