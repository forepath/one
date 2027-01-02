import type { RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, SignedIn } from '@forepath/shared/backend/util-access';
import { Body, Controller, Delete, HttpCode, HttpStatus, Param, Patch, Post, Put, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';

import { NETWORK_MANAGER_WRITE_THROTTLE, uuidPipe } from '../constants/network-routes.constants';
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
import { customerActor } from '../utils/network-actors.utils';

/** Addresses, routes, forwarding, NAT, bonds, VLANs and the state of interfaces of the caller's own services. */
@SignedIn()
@Controller('subscriptions/:subscriptionId/items/:itemId/network-manager')
export class NetworkInterfacesController {
  constructor(
    private readonly entries: NetworkManagerEntriesService,
    private readonly links: NetworkManagerLinksService,
  ) {}

  /** Adds a secondary address to an interface (kept after reboots). */
  @RequireScopes('network:write')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  @Post('addresses')
  @HttpCode(HttpStatus.OK)
  async addAddress(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Body() dto: NetworkAddressCreateDto,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    return await this.entries.addAddress(subscriptionId, itemId, dto, customerActor(req));
  }

  /** Removes an address added through Decabill. */
  @RequireScopes('network:write')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  @Delete('addresses/:entryId')
  @HttpCode(HttpStatus.OK)
  async removeAddress(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Param('entryId', uuidPipe) entryId: string,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    return await this.entries.removeAddress(subscriptionId, itemId, entryId, customerActor(req));
  }

  /** Adds a static route (kept after reboots). */
  @RequireScopes('network:write')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  @Post('routes')
  @HttpCode(HttpStatus.OK)
  async addRoute(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Body() dto: NetworkRouteCreateDto,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    return await this.entries.addRoute(subscriptionId, itemId, dto, customerActor(req));
  }

  /** Removes a route added through Decabill. */
  @RequireScopes('network:write')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  @Delete('routes/:entryId')
  @HttpCode(HttpStatus.OK)
  async removeRoute(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Param('entryId', uuidPipe) entryId: string,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    return await this.entries.removeRoute(subscriptionId, itemId, entryId, customerActor(req));
  }

  /** Turns IPv4 or IPv6 forwarding on or off. */
  @RequireScopes('network:write')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  @Put('forwarding')
  @HttpCode(HttpStatus.OK)
  async setForwarding(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Body() dto: NetworkForwardingDto,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    return await this.entries.setForwarding(subscriptionId, itemId, dto, customerActor(req));
  }

  /** Adds a NAT masquerade rule (source network leaving through an interface). */
  @RequireScopes('network:write')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  @Post('masquerades')
  @HttpCode(HttpStatus.OK)
  async addMasquerade(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Body() dto: NetworkMasqueradeCreateDto,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    return await this.entries.addMasquerade(subscriptionId, itemId, dto, customerActor(req));
  }

  /** Removes a NAT masquerade rule. */
  @RequireScopes('network:write')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  @Delete('masquerades/:entryId')
  @HttpCode(HttpStatus.OK)
  async removeMasquerade(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Param('entryId', uuidPipe) entryId: string,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    return await this.entries.removeMasquerade(subscriptionId, itemId, entryId, customerActor(req));
  }

  /** Creates a bond of free physical or dummy interfaces (never the primary interface; kept after reboots). */
  @RequireScopes('network:write')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  @Post('bonds')
  @HttpCode(HttpStatus.OK)
  async createBond(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Body() dto: NetworkBondCreateDto,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    return await this.links.createBond(subscriptionId, itemId, dto, customerActor(req));
  }

  /** Updates a bond created by Decabill (system bonds are read-only). */
  @RequireScopes('network:write')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  @Patch('bonds/:entryId')
  @HttpCode(HttpStatus.OK)
  async updateBond(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Param('entryId', uuidPipe) entryId: string,
    @Body() dto: NetworkBondUpdateDto,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    return await this.links.updateBond(subscriptionId, itemId, entryId, dto, customerActor(req));
  }

  /** Removes a bond created by Decabill (refused while addresses, routes, NAT rules or VLANs use it). */
  @RequireScopes('network:write')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  @Delete('bonds/:entryId')
  @HttpCode(HttpStatus.OK)
  async deleteBond(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Param('entryId', uuidPipe) entryId: string,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    return await this.links.deleteBond(subscriptionId, itemId, entryId, customerActor(req));
  }

  /** Creates a VLAN on a physical interface, a bond or a Layer-2 tunnel (kept after reboots). */
  @RequireScopes('network:write')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  @Post('vlans')
  @HttpCode(HttpStatus.OK)
  async createVlan(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Body() dto: NetworkVlanCreateDto,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    return await this.links.createVlan(subscriptionId, itemId, dto, customerActor(req));
  }

  /** Updates a VLAN created by Decabill (system VLANs are read-only). */
  @RequireScopes('network:write')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  @Patch('vlans/:entryId')
  @HttpCode(HttpStatus.OK)
  async updateVlan(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Param('entryId', uuidPipe) entryId: string,
    @Body() dto: NetworkVlanUpdateDto,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    return await this.links.updateVlan(subscriptionId, itemId, entryId, dto, customerActor(req));
  }

  /** Removes a VLAN created by Decabill (refused while addresses, routes or NAT rules use it). */
  @RequireScopes('network:write')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  @Delete('vlans/:entryId')
  @HttpCode(HttpStatus.OK)
  async deleteVlan(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Param('entryId', uuidPipe) entryId: string,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    return await this.links.deleteVlan(subscriptionId, itemId, entryId, customerActor(req));
  }

  /** Brings an interface up or down (not the primary interface; not kept after reboots). */
  @RequireScopes('network:write')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  @Put('interfaces/:interfaceName/state')
  @HttpCode(HttpStatus.OK)
  async setLinkState(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Param('interfaceName') interfaceName: string,
    @Body() dto: NetworkLinkStateDto,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    return await this.entries.setLinkState(subscriptionId, itemId, interfaceName, dto, customerActor(req));
  }
}
