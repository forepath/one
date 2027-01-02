import type { RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, UserRole, UsersRoles } from '@forepath/shared/backend/util-access';
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Patch, Post, Req } from '@nestjs/common';

import { uuidPipe } from '../constants/interconnect-routes.constants';
import {
  type InterconnectLinkDto,
  type InterconnectLinkEndpointCandidatesDto,
  InterconnectLinkUpdateDto,
  InterconnectPskRotateDto,
} from '../dto/interconnect-links.dto';
import { InterconnectLinkEndpointsService } from '../services/links/interconnect-link-endpoints.service';
import { InterconnectLinksService } from '../services/links/interconnect-links.service';
import { adminActor } from '../utils/interconnect-actors.utils';

/** Links between the members of networks, for administrators and managers (`interconnect:admin`, always writable). */
@Controller('admin/billing/contributor/addon/interconnect')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
export class AdminInterconnectLinksController {
  constructor(
    private readonly links: InterconnectLinksService,
    private readonly linkEndpoints: InterconnectLinkEndpointsService,
  ) {}

  /** Links with transport, underlay, health and counters. */
  @Get('networks/:networkId/links')
  @RequireScopes('interconnect:admin')
  async listLinks(
    @Param('networkId', uuidPipe) networkId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectLinkDto[]> {
    return await this.links.listLinks(networkId, adminActor(req));
  }

  /** Underlay addresses each end of the link can be pinned to (cached host state). */
  @Get('networks/:networkId/links/:linkId/endpoint-candidates')
  @RequireScopes('interconnect:admin')
  async listEndpointCandidates(
    @Param('networkId', uuidPipe) networkId: string,
    @Param('linkId', uuidPipe) linkId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectLinkEndpointCandidatesDto> {
    return await this.linkEndpoints.listEndpointCandidates(networkId, linkId, adminActor(req));
  }

  /** Pins transport / underlay / endpoints of a link or toggles its pre-shared key. */
  @Patch('networks/:networkId/links/:linkId')
  @RequireScopes('interconnect:admin')
  @HttpCode(HttpStatus.OK)
  async updateLink(
    @Param('networkId', uuidPipe) networkId: string,
    @Param('linkId', uuidPipe) linkId: string,
    @Body() dto: InterconnectLinkUpdateDto,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectLinkDto> {
    return await this.links.updateLink(networkId, linkId, dto, adminActor(req));
  }

  /** New pre-shared key for both ends (transit only, never stored). */
  @Post('networks/:networkId/links/:linkId/psk/rotate')
  @RequireScopes('interconnect:admin')
  @HttpCode(HttpStatus.OK)
  async rotatePsk(
    @Param('networkId', uuidPipe) networkId: string,
    @Param('linkId', uuidPipe) linkId: string,
    @Body() dto: InterconnectPskRotateDto,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectLinkDto> {
    return await this.links.rotatePsk(networkId, linkId, dto, adminActor(req));
  }
}
