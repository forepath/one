import type { RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, SignedIn } from '@forepath/shared/backend/util-access';
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, Put, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';

import { INTERCONNECT_WRITE_THROTTLE, uuidPipe } from '../constants/interconnect-routes.constants';
import {
  InterconnectPeeringAcceptDto,
  InterconnectPeeringCreateDto,
  type InterconnectPeeringDto,
  type InterconnectPeeringInvitationDto,
  InterconnectPeeringUpdateDto,
} from '../dto/interconnect-peerings.dto';
import { InterconnectPeeringEndService } from '../services/peerings/interconnect-peering-end.service';
import { InterconnectPeeringPrefixesService } from '../services/peerings/interconnect-peering-prefixes.service';
import { InterconnectPeeringsService } from '../services/peerings/interconnect-peerings.service';
import { customerActor } from '../utils/interconnect-actors.utils';

/** Peerings with networks of others, for customers. They only read when an add-on of theirs says so. */
@SignedIn()
@Controller('contributor/addon/interconnect')
export class InterconnectPeeringsController {
  constructor(
    private readonly peeringPrefixes: InterconnectPeeringPrefixesService,
    private readonly peeringEnd: InterconnectPeeringEndService,
    private readonly peerings: InterconnectPeeringsService,
  ) {}

  /** Peerings of the network (the other side: network name and prefixes only). */
  @RequireScopes('interconnect:read')
  @Get('networks/:networkId/peerings')
  async listPeerings(
    @Param('networkId', uuidPipe) networkId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectPeeringDto[]> {
    return await this.peerings.listPeerings(networkId, customerActor(req));
  }

  /** Creates a single-use, expiring invitation (the token is shown once). */
  @RequireScopes('interconnect:write')
  @Throttle(INTERCONNECT_WRITE_THROTTLE)
  @Post('networks/:networkId/peerings')
  @HttpCode(HttpStatus.CREATED)
  async createPeering(
    @Param('networkId', uuidPipe) networkId: string,
    @Body() dto: InterconnectPeeringCreateDto,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectPeeringInvitationDto> {
    return await this.peerings.createInvitation(networkId, dto, customerActor(req));
  }

  /** Changes the prefixes this side shares (extensions of an accepted peering wait for the other side). */
  @RequireScopes('interconnect:write')
  @Throttle(INTERCONNECT_WRITE_THROTTLE)
  @Put('networks/:networkId/peerings/:peeringId')
  @HttpCode(HttpStatus.OK)
  async updatePeering(
    @Param('networkId', uuidPipe) networkId: string,
    @Param('peeringId', uuidPipe) peeringId: string,
    @Body() dto: InterconnectPeeringUpdateDto,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectPeeringDto> {
    return await this.peeringPrefixes.updatePrefixes(networkId, peeringId, dto, customerActor(req));
  }

  /** Confirms the other side's prefix proposal (it becomes effective). */
  @RequireScopes('interconnect:write')
  @Throttle(INTERCONNECT_WRITE_THROTTLE)
  @Post('networks/:networkId/peerings/:peeringId/confirm-prefixes')
  @HttpCode(HttpStatus.OK)
  async confirmPeeringPrefixes(
    @Param('networkId', uuidPipe) networkId: string,
    @Param('peeringId', uuidPipe) peeringId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectPeeringDto> {
    return await this.peeringPrefixes.confirmPrefixes(networkId, peeringId, customerActor(req));
  }

  /** Rejects the other side's prefix proposal (the effective prefixes stay). */
  @RequireScopes('interconnect:write')
  @Throttle(INTERCONNECT_WRITE_THROTTLE)
  @Post('networks/:networkId/peerings/:peeringId/reject-prefixes')
  @HttpCode(HttpStatus.OK)
  async rejectPeeringPrefixes(
    @Param('networkId', uuidPipe) networkId: string,
    @Param('peeringId', uuidPipe) peeringId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectPeeringDto> {
    return await this.peeringPrefixes.rejectPrefixes(networkId, peeringId, customerActor(req));
  }

  /** Revokes a peering (either side). */
  @RequireScopes('interconnect:write')
  @Throttle(INTERCONNECT_WRITE_THROTTLE)
  @Delete('networks/:networkId/peerings/:peeringId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async revokePeering(
    @Param('networkId', uuidPipe) networkId: string,
    @Param('peeringId', uuidPipe) peeringId: string,
    @Req() req?: RequestWithUser,
  ): Promise<void> {
    await this.peeringEnd.revoke(networkId, peeringId, customerActor(req));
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
    return await this.peerings.accept(dto, customerActor(req));
  }
}
