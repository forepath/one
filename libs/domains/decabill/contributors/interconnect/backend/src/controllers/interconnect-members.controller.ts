import type { RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, SignedIn } from '@forepath/shared/backend/util-access';
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';

import { INTERCONNECT_WRITE_THROTTLE, uuidPipe } from '../constants/interconnect-routes.constants';
import {
  type InterconnectExternalConfigDto,
  InterconnectExternalMemberCreateDto,
  type InterconnectExternalMemberResultDto,
  type InterconnectMemberDto,
  InterconnectMemberUpdateDto,
  InterconnectServerMemberCreateDto,
} from '../dto/interconnect-members.dto';
import {
  InterconnectSubnetCreateDto,
  type InterconnectSubnetDto,
  InterconnectSubnetUpdateDto,
} from '../dto/interconnect-subnets.dto';
import { InterconnectExternalMembersService } from '../services/networks/interconnect-external-members.service';
import { InterconnectMembersService } from '../services/networks/interconnect-members.service';
import { InterconnectServerMembersService } from '../services/networks/interconnect-server-members.service';
import { InterconnectSubnetsService } from '../services/networks/interconnect-subnets.service';
import type { InterconnectSummaryPrivateNetwork } from '../types/interconnect-summary.types';
import { customerActor } from '../utils/interconnect-actors.utils';

/** Servers and devices in networks, and the subnets behind them, for customers. They only read when an add-on of theirs says so. */
@SignedIn()
@Controller('contributor/addon/interconnect')
export class InterconnectMembersController {
  constructor(
    private readonly serverMembers: InterconnectServerMembersService,
    private readonly externalMembers: InterconnectExternalMembersService,
    private readonly members: InterconnectMembersService,
    private readonly subnets: InterconnectSubnetsService,
  ) {}

  /** Adds an own service with Interconnect active (joins in the background). */
  @RequireScopes('interconnect:write')
  @Throttle(INTERCONNECT_WRITE_THROTTLE)
  @Post('networks/:networkId/members/servers')
  @HttpCode(HttpStatus.CREATED)
  async addServerMember(
    @Param('networkId', uuidPipe) networkId: string,
    @Body() dto: InterconnectServerMemberCreateDto,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectMemberDto> {
    return await this.serverMembers.addServerMember(networkId, dto, customerActor(req));
  }

  /** Adds an external WireGuard device by its public key; returns its configuration parts (no private key). */
  @RequireScopes('interconnect:write')
  @Throttle(INTERCONNECT_WRITE_THROTTLE)
  @Post('networks/:networkId/members/external')
  @HttpCode(HttpStatus.CREATED)
  async addExternalMember(
    @Param('networkId', uuidPipe) networkId: string,
    @Body() dto: InterconnectExternalMemberCreateDto,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectExternalMemberResultDto> {
    return await this.externalMembers.addExternalMember(networkId, dto, customerActor(req));
  }

  /** Renames a member or changes its role (member, hub, gateway). */
  @RequireScopes('interconnect:write')
  @Throttle(INTERCONNECT_WRITE_THROTTLE)
  @Patch('networks/:networkId/members/:memberId')
  @HttpCode(HttpStatus.OK)
  async updateMember(
    @Param('networkId', uuidPipe) networkId: string,
    @Param('memberId', uuidPipe) memberId: string,
    @Body() dto: InterconnectMemberUpdateDto,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectMemberDto> {
    return await this.members.updateMember(networkId, memberId, dto, customerActor(req));
  }

  /** Removes a member (its links go; peerings of a gateway are revoked). */
  @RequireScopes('interconnect:write')
  @Throttle(INTERCONNECT_WRITE_THROTTLE)
  @Delete('networks/:networkId/members/:memberId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeMember(
    @Param('networkId', uuidPipe) networkId: string,
    @Param('memberId', uuidPipe) memberId: string,
    @Req() req?: RequestWithUser,
  ): Promise<void> {
    await this.members.removeMember(networkId, memberId, customerActor(req));
  }

  /** Private subnets the Network Manager detected on the member's server. */
  @RequireScopes('interconnect:read')
  @Get('networks/:networkId/members/:memberId/subnet-candidates')
  async listSubnetCandidates(
    @Param('networkId', uuidPipe) networkId: string,
    @Param('memberId', uuidPipe) memberId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectSummaryPrivateNetwork[]> {
    return await this.subnets.listSubnetCandidates(networkId, memberId, customerActor(req));
  }

  /** Configuration parts of an external device (never a private key). */
  @RequireScopes('interconnect:read')
  @Get('networks/:networkId/external-members/:memberId/config')
  async getExternalConfig(
    @Param('networkId', uuidPipe) networkId: string,
    @Param('memberId', uuidPipe) memberId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectExternalConfigDto> {
    return await this.externalMembers.getExternalConfig(networkId, memberId, customerActor(req));
  }

  /** Subnets announced by gateways and external devices. */
  @RequireScopes('interconnect:read')
  @Get('networks/:networkId/subnets')
  async listSubnets(
    @Param('networkId', uuidPipe) networkId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectSubnetDto[]> {
    return await this.subnets.listSubnets(networkId, customerActor(req));
  }

  /** Announces a subnet behind a gateway (manual or detected). */
  @RequireScopes('interconnect:write')
  @Throttle(INTERCONNECT_WRITE_THROTTLE)
  @Post('networks/:networkId/subnets')
  @HttpCode(HttpStatus.CREATED)
  async createSubnet(
    @Param('networkId', uuidPipe) networkId: string,
    @Body() dto: InterconnectSubnetCreateDto,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectSubnetDto> {
    return await this.subnets.createSubnet(networkId, dto, customerActor(req));
  }

  /** Changes the route metric of a subnet. */
  @RequireScopes('interconnect:write')
  @Throttle(INTERCONNECT_WRITE_THROTTLE)
  @Patch('networks/:networkId/subnets/:subnetId')
  @HttpCode(HttpStatus.OK)
  async updateSubnet(
    @Param('networkId', uuidPipe) networkId: string,
    @Param('subnetId', uuidPipe) subnetId: string,
    @Body() dto: InterconnectSubnetUpdateDto,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectSubnetDto> {
    return await this.subnets.updateSubnet(networkId, subnetId, dto, customerActor(req));
  }

  /** Withdraws a subnet. */
  @RequireScopes('interconnect:write')
  @Throttle(INTERCONNECT_WRITE_THROTTLE)
  @Delete('networks/:networkId/subnets/:subnetId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteSubnet(
    @Param('networkId', uuidPipe) networkId: string,
    @Param('subnetId', uuidPipe) subnetId: string,
    @Req() req?: RequestWithUser,
  ): Promise<void> {
    await this.subnets.deleteSubnet(networkId, subnetId, customerActor(req));
  }
}
