import type { RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, UserRole, UsersRoles } from '@forepath/shared/backend/util-access';
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Req } from '@nestjs/common';

import { uuidPipe } from '../constants/interconnect-routes.constants';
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
import { adminActor } from '../utils/interconnect-actors.utils';

/** Servers and devices in networks, and the subnets behind them, for administrators and managers (`interconnect:admin`, always writable). */
@Controller('admin/billing/contributor/addon/interconnect')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
export class AdminInterconnectMembersController {
  constructor(
    private readonly serverMembers: InterconnectServerMembersService,
    private readonly externalMembers: InterconnectExternalMembersService,
    private readonly members: InterconnectMembersService,
    private readonly subnets: InterconnectSubnetsService,
  ) {}

  /** Adds an own service with Interconnect active (joins in the background). */
  @Post('networks/:networkId/members/servers')
  @RequireScopes('interconnect:admin')
  @HttpCode(HttpStatus.CREATED)
  async addServerMember(
    @Param('networkId', uuidPipe) networkId: string,
    @Body() dto: InterconnectServerMemberCreateDto,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectMemberDto> {
    return await this.serverMembers.addServerMember(networkId, dto, adminActor(req));
  }

  /** Adds an external WireGuard device by its public key; returns its configuration parts (no private key). */
  @Post('networks/:networkId/members/external')
  @RequireScopes('interconnect:admin')
  @HttpCode(HttpStatus.CREATED)
  async addExternalMember(
    @Param('networkId', uuidPipe) networkId: string,
    @Body() dto: InterconnectExternalMemberCreateDto,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectExternalMemberResultDto> {
    return await this.externalMembers.addExternalMember(networkId, dto, adminActor(req));
  }

  /** Renames a member or changes its role (member, hub, gateway). */
  @Patch('networks/:networkId/members/:memberId')
  @RequireScopes('interconnect:admin')
  @HttpCode(HttpStatus.OK)
  async updateMember(
    @Param('networkId', uuidPipe) networkId: string,
    @Param('memberId', uuidPipe) memberId: string,
    @Body() dto: InterconnectMemberUpdateDto,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectMemberDto> {
    return await this.members.updateMember(networkId, memberId, dto, adminActor(req));
  }

  /** Removes a member (its links go; peerings of a gateway are revoked). */
  @Delete('networks/:networkId/members/:memberId')
  @RequireScopes('interconnect:admin')
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeMember(
    @Param('networkId', uuidPipe) networkId: string,
    @Param('memberId', uuidPipe) memberId: string,
    @Req() req?: RequestWithUser,
  ): Promise<void> {
    await this.members.removeMember(networkId, memberId, adminActor(req));
  }

  /** Private subnets the Network Manager detected on the member's server. */
  @Get('networks/:networkId/members/:memberId/subnet-candidates')
  @RequireScopes('interconnect:admin')
  async listSubnetCandidates(
    @Param('networkId', uuidPipe) networkId: string,
    @Param('memberId', uuidPipe) memberId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectSummaryPrivateNetwork[]> {
    return await this.subnets.listSubnetCandidates(networkId, memberId, adminActor(req));
  }

  /** Configuration parts of an external device (never a private key). */
  @Get('networks/:networkId/external-members/:memberId/config')
  @RequireScopes('interconnect:admin')
  async getExternalConfig(
    @Param('networkId', uuidPipe) networkId: string,
    @Param('memberId', uuidPipe) memberId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectExternalConfigDto> {
    return await this.externalMembers.getExternalConfig(networkId, memberId, adminActor(req));
  }

  /** Subnets announced by gateways and external devices. */
  @Get('networks/:networkId/subnets')
  @RequireScopes('interconnect:admin')
  async listSubnets(
    @Param('networkId', uuidPipe) networkId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectSubnetDto[]> {
    return await this.subnets.listSubnets(networkId, adminActor(req));
  }

  /** Announces a subnet behind a gateway (manual or detected). */
  @Post('networks/:networkId/subnets')
  @RequireScopes('interconnect:admin')
  @HttpCode(HttpStatus.CREATED)
  async createSubnet(
    @Param('networkId', uuidPipe) networkId: string,
    @Body() dto: InterconnectSubnetCreateDto,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectSubnetDto> {
    return await this.subnets.createSubnet(networkId, dto, adminActor(req));
  }

  /** Changes the route metric of a subnet. */
  @Patch('networks/:networkId/subnets/:subnetId')
  @RequireScopes('interconnect:admin')
  @HttpCode(HttpStatus.OK)
  async updateSubnet(
    @Param('networkId', uuidPipe) networkId: string,
    @Param('subnetId', uuidPipe) subnetId: string,
    @Body() dto: InterconnectSubnetUpdateDto,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectSubnetDto> {
    return await this.subnets.updateSubnet(networkId, subnetId, dto, adminActor(req));
  }

  /** Withdraws a subnet. */
  @Delete('networks/:networkId/subnets/:subnetId')
  @RequireScopes('interconnect:admin')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteSubnet(
    @Param('networkId', uuidPipe) networkId: string,
    @Param('subnetId', uuidPipe) subnetId: string,
    @Req() req?: RequestWithUser,
  ): Promise<void> {
    await this.subnets.deleteSubnet(networkId, subnetId, adminActor(req));
  }
}
