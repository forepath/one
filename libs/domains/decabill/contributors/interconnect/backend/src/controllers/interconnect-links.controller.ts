import type { RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, SignedIn } from '@forepath/shared/backend/util-access';
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Patch, Post, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';

import { INTERCONNECT_WRITE_THROTTLE, uuidPipe } from '../constants/interconnect-routes.constants';
import {
  type InterconnectLinkDto,
  type InterconnectLinkEndpointCandidatesDto,
  InterconnectLinkUpdateDto,
  InterconnectPskRotateDto,
} from '../dto/interconnect-links.dto';
import { InterconnectLinkEndpointsService } from '../services/links/interconnect-link-endpoints.service';
import { InterconnectLinksService } from '../services/links/interconnect-links.service';
import { customerActor } from '../utils/interconnect-actors.utils';

/** Links between the members of networks, for customers. They only read when an add-on of theirs says so. */
@SignedIn()
@Controller('contributor/addon/interconnect')
export class InterconnectLinksController {
  constructor(
    private readonly links: InterconnectLinksService,
    private readonly linkEndpoints: InterconnectLinkEndpointsService,
  ) {}

  /** Links with transport, underlay, health and counters. */
  @RequireScopes('interconnect:read')
  @Get('networks/:networkId/links')
  async listLinks(
    @Param('networkId', uuidPipe) networkId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectLinkDto[]> {
    return await this.links.listLinks(networkId, customerActor(req));
  }

  /** Underlay addresses each end of the link can be pinned to (cached host state). */
  @RequireScopes('interconnect:read')
  @Get('networks/:networkId/links/:linkId/endpoint-candidates')
  async listEndpointCandidates(
    @Param('networkId', uuidPipe) networkId: string,
    @Param('linkId', uuidPipe) linkId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectLinkEndpointCandidatesDto> {
    return await this.linkEndpoints.listEndpointCandidates(networkId, linkId, customerActor(req));
  }

  /** Pins transport / underlay / endpoints of a link or toggles its pre-shared key. */
  @RequireScopes('interconnect:write')
  @Throttle(INTERCONNECT_WRITE_THROTTLE)
  @Patch('networks/:networkId/links/:linkId')
  @HttpCode(HttpStatus.OK)
  async updateLink(
    @Param('networkId', uuidPipe) networkId: string,
    @Param('linkId', uuidPipe) linkId: string,
    @Body() dto: InterconnectLinkUpdateDto,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectLinkDto> {
    return await this.links.updateLink(networkId, linkId, dto, customerActor(req));
  }

  /** New pre-shared key for both ends (transit only, never stored). */
  @RequireScopes('interconnect:write')
  @Throttle(INTERCONNECT_WRITE_THROTTLE)
  @Post('networks/:networkId/links/:linkId/psk/rotate')
  @HttpCode(HttpStatus.OK)
  async rotatePsk(
    @Param('networkId', uuidPipe) networkId: string,
    @Param('linkId', uuidPipe) linkId: string,
    @Body() dto: InterconnectPskRotateDto,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectLinkDto> {
    return await this.links.rotatePsk(networkId, linkId, dto, customerActor(req));
  }
}
