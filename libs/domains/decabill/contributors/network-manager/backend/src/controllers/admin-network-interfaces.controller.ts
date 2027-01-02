import type { RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, UserRole, UsersRoles } from '@forepath/shared/backend/util-access';
import { Body, Controller, Delete, HttpCode, HttpStatus, Param, Patch, Post, Put, Req } from '@nestjs/common';

import { uuidPipe } from '../constants/network-routes.constants';
import {
  NetworkAddressCreateDto,
  NetworkForwardingDto,
  NetworkMasqueradeCreateDto,
  NetworkRouteCreateDto,
} from '../dto/network-entries.dto';
import {
  NetworkBondCreateDto,
  NetworkBondUpdateDto,
  NetworkLinkStateDto,
  NetworkVlanCreateDto,
  NetworkVlanUpdateDto,
} from '../dto/network-links.dto';
import type { NetworkChangeResultDto } from '../dto/network-overview.dto';
import { NetworkManagerEntriesService } from '../services/network-manager-entries.service';
import { NetworkManagerLinksService } from '../services/network-manager-links.service';
import { adminActor } from '../utils/network-actors.utils';

/** Addresses, routes, forwarding, NAT, bonds, VLANs and the state of interfaces of every service for administrators and managers (`network:admin`, always writable). */
@Controller('admin/billing/subscriptions/:subscriptionId/items/:itemId/network-manager')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
export class AdminNetworkInterfacesController {
  constructor(
    private readonly entries: NetworkManagerEntriesService,
    private readonly links: NetworkManagerLinksService,
  ) {}

  /** Adds a secondary address to an interface (kept after reboots). */
  @Post('addresses')
  @RequireScopes('network:admin')
  @HttpCode(HttpStatus.OK)
  async addAddress(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Body() dto: NetworkAddressCreateDto,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    return await this.entries.addAddress(subscriptionId, itemId, dto, adminActor(req));
  }

  /** Removes an address added through Decabill. */
  @Delete('addresses/:entryId')
  @RequireScopes('network:admin')
  @HttpCode(HttpStatus.OK)
  async removeAddress(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Param('entryId', uuidPipe) entryId: string,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    return await this.entries.removeAddress(subscriptionId, itemId, entryId, adminActor(req));
  }

  /** Adds a static route (kept after reboots). */
  @Post('routes')
  @RequireScopes('network:admin')
  @HttpCode(HttpStatus.OK)
  async addRoute(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Body() dto: NetworkRouteCreateDto,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    return await this.entries.addRoute(subscriptionId, itemId, dto, adminActor(req));
  }

  /** Removes a route added through Decabill. */
  @Delete('routes/:entryId')
  @RequireScopes('network:admin')
  @HttpCode(HttpStatus.OK)
  async removeRoute(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Param('entryId', uuidPipe) entryId: string,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    return await this.entries.removeRoute(subscriptionId, itemId, entryId, adminActor(req));
  }

  /** Turns IPv4 or IPv6 forwarding on or off. */
  @Put('forwarding')
  @RequireScopes('network:admin')
  @HttpCode(HttpStatus.OK)
  async setForwarding(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Body() dto: NetworkForwardingDto,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    return await this.entries.setForwarding(subscriptionId, itemId, dto, adminActor(req));
  }

  /** Adds a NAT masquerade rule (source network leaving through an interface). */
  @Post('masquerades')
  @RequireScopes('network:admin')
  @HttpCode(HttpStatus.OK)
  async addMasquerade(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Body() dto: NetworkMasqueradeCreateDto,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    return await this.entries.addMasquerade(subscriptionId, itemId, dto, adminActor(req));
  }

  /** Removes a NAT masquerade rule. */
  @Delete('masquerades/:entryId')
  @RequireScopes('network:admin')
  @HttpCode(HttpStatus.OK)
  async removeMasquerade(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Param('entryId', uuidPipe) entryId: string,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    return await this.entries.removeMasquerade(subscriptionId, itemId, entryId, adminActor(req));
  }

  /** Creates a bond of free physical or dummy interfaces (never the primary interface; kept after reboots). */
  @Post('bonds')
  @RequireScopes('network:admin')
  @HttpCode(HttpStatus.OK)
  async createBond(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Body() dto: NetworkBondCreateDto,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    return await this.links.createBond(subscriptionId, itemId, dto, adminActor(req));
  }

  /** Updates a bond created by Decabill (system bonds are read-only). */
  @Patch('bonds/:entryId')
  @RequireScopes('network:admin')
  @HttpCode(HttpStatus.OK)
  async updateBond(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Param('entryId', uuidPipe) entryId: string,
    @Body() dto: NetworkBondUpdateDto,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    return await this.links.updateBond(subscriptionId, itemId, entryId, dto, adminActor(req));
  }

  /** Removes a bond created by Decabill (refused while addresses, routes, NAT rules or VLANs use it). */
  @Delete('bonds/:entryId')
  @RequireScopes('network:admin')
  @HttpCode(HttpStatus.OK)
  async deleteBond(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Param('entryId', uuidPipe) entryId: string,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    return await this.links.deleteBond(subscriptionId, itemId, entryId, adminActor(req));
  }

  /** Creates a VLAN on a physical interface, a bond or a Layer-2 tunnel (kept after reboots). */
  @Post('vlans')
  @RequireScopes('network:admin')
  @HttpCode(HttpStatus.OK)
  async createVlan(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Body() dto: NetworkVlanCreateDto,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    return await this.links.createVlan(subscriptionId, itemId, dto, adminActor(req));
  }

  /** Updates a VLAN created by Decabill (system VLANs are read-only). */
  @Patch('vlans/:entryId')
  @RequireScopes('network:admin')
  @HttpCode(HttpStatus.OK)
  async updateVlan(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Param('entryId', uuidPipe) entryId: string,
    @Body() dto: NetworkVlanUpdateDto,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    return await this.links.updateVlan(subscriptionId, itemId, entryId, dto, adminActor(req));
  }

  /** Removes a VLAN created by Decabill (refused while addresses, routes or NAT rules use it). */
  @Delete('vlans/:entryId')
  @RequireScopes('network:admin')
  @HttpCode(HttpStatus.OK)
  async deleteVlan(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Param('entryId', uuidPipe) entryId: string,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    return await this.links.deleteVlan(subscriptionId, itemId, entryId, adminActor(req));
  }

  /** Brings an interface up or down (not the primary interface; not kept after reboots). */
  @Put('interfaces/:interfaceName/state')
  @RequireScopes('network:admin')
  @HttpCode(HttpStatus.OK)
  async setLinkState(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Param('interfaceName') interfaceName: string,
    @Body() dto: NetworkLinkStateDto,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    return await this.entries.setLinkState(subscriptionId, itemId, interfaceName, dto, adminActor(req));
  }
}
