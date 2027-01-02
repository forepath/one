import type { RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, UserRole, UsersRoles } from '@forepath/shared/backend/util-access';
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, Put, Req } from '@nestjs/common';

import { uuidPipe } from '../constants/interconnect-routes.constants';
import {
  InterconnectPeeringCreateDto,
  type InterconnectPeeringDto,
  type InterconnectPeeringInvitationDto,
  InterconnectPeeringUpdateDto,
} from '../dto/interconnect-peerings.dto';
import { InterconnectPeeringEndService } from '../services/peerings/interconnect-peering-end.service';
import { InterconnectPeeringPrefixesService } from '../services/peerings/interconnect-peering-prefixes.service';
import { InterconnectPeeringsService } from '../services/peerings/interconnect-peerings.service';
import { adminActor } from '../utils/interconnect-actors.utils';

/** Peerings with networks of others, for administrators and managers (`interconnect:admin`, always writable). */
@Controller('admin/billing/contributor/addon/interconnect')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
export class AdminInterconnectPeeringsController {
  constructor(
    private readonly peeringPrefixes: InterconnectPeeringPrefixesService,
    private readonly peeringEnd: InterconnectPeeringEndService,
    private readonly peerings: InterconnectPeeringsService,
  ) {}

  /** Peerings of the network (the other side: network name and prefixes only). */
  @Get('networks/:networkId/peerings')
  @RequireScopes('interconnect:admin')
  async listPeerings(
    @Param('networkId', uuidPipe) networkId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectPeeringDto[]> {
    return await this.peerings.listPeerings(networkId, adminActor(req));
  }

  /** Creates a single-use, expiring invitation (the token is shown once). */
  @Post('networks/:networkId/peerings')
  @RequireScopes('interconnect:admin')
  @HttpCode(HttpStatus.CREATED)
  async createPeering(
    @Param('networkId', uuidPipe) networkId: string,
    @Body() dto: InterconnectPeeringCreateDto,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectPeeringInvitationDto> {
    return await this.peerings.createInvitation(networkId, dto, adminActor(req));
  }

  /** Changes the prefixes this side shares (extensions of an accepted peering wait for the other side). */
  @Put('networks/:networkId/peerings/:peeringId')
  @RequireScopes('interconnect:admin')
  @HttpCode(HttpStatus.OK)
  async updatePeering(
    @Param('networkId', uuidPipe) networkId: string,
    @Param('peeringId', uuidPipe) peeringId: string,
    @Body() dto: InterconnectPeeringUpdateDto,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectPeeringDto> {
    return await this.peeringPrefixes.updatePrefixes(networkId, peeringId, dto, adminActor(req));
  }

  /** Confirms the other side's prefix proposal on behalf of this network (it becomes effective). */
  @Post('networks/:networkId/peerings/:peeringId/confirm-prefixes')
  @RequireScopes('interconnect:admin')
  @HttpCode(HttpStatus.OK)
  async confirmPeeringPrefixes(
    @Param('networkId', uuidPipe) networkId: string,
    @Param('peeringId', uuidPipe) peeringId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectPeeringDto> {
    return await this.peeringPrefixes.confirmPrefixes(networkId, peeringId, adminActor(req));
  }

  /** Rejects the other side's prefix proposal on behalf of this network. */
  @Post('networks/:networkId/peerings/:peeringId/reject-prefixes')
  @RequireScopes('interconnect:admin')
  @HttpCode(HttpStatus.OK)
  async rejectPeeringPrefixes(
    @Param('networkId', uuidPipe) networkId: string,
    @Param('peeringId', uuidPipe) peeringId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectPeeringDto> {
    return await this.peeringPrefixes.rejectPrefixes(networkId, peeringId, adminActor(req));
  }

  /** Revokes a peering (either side). */
  @Delete('networks/:networkId/peerings/:peeringId')
  @RequireScopes('interconnect:admin')
  @HttpCode(HttpStatus.NO_CONTENT)
  async revokePeering(
    @Param('networkId', uuidPipe) networkId: string,
    @Param('peeringId', uuidPipe) peeringId: string,
    @Req() req?: RequestWithUser,
  ): Promise<void> {
    await this.peeringEnd.revoke(networkId, peeringId, adminActor(req));
  }
}
