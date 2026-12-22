import { RequireScopes } from '@forepath/identity/backend';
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

import { getUserFromRequest, type RequestWithUser } from '../../../utils/billing-access.utils';
import {
  NetworkAddressCreateDto,
  NetworkBondCreateDto,
  NetworkBondUpdateDto,
  NetworkFirewallEnableDto,
  NetworkFirewallRuleCreateDto,
  NetworkForwardingDto,
  NetworkLinkStateDto,
  NetworkMasqueradeCreateDto,
  NetworkRouteCreateDto,
  NetworkVlanCreateDto,
  NetworkVlanUpdateDto,
  type NetworkChangeResultDto,
  type NetworkManagerOverviewDto,
} from '../dto/network-manager.dto';
import { NetworkManagerService, type NetworkAccessOptions } from '../services/network-manager.service';

/** Writes change the server's firewall or network (each with a rollback timer): same limit as the DNS Manager. */
export const NETWORK_MANAGER_WRITE_THROTTLE = { default: { limit: 30, ttl: 60_000 } };

/**
 * Network Manager of the caller's own services (`network:read` for the overview, `network:write` for changes; the
 * catalog add-on may make it read-only for customers). Every change is audited as `network_manager.<type>.<action>`
 * and published as `addon.action_performed`; confirmed changes as `network_change.applied`.
 */
@Controller('subscriptions/:subscriptionId/items/:itemId/network-manager')
export class NetworkManagerController {
  constructor(private readonly networkManager: NetworkManagerService) {}

  /** Firewall, interfaces, routes, forwarding, NAT and the recent changes of the server (live). */
  @RequireScopes('network:read')
  @Get()
  async getOverview(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkManagerOverviewDto> {
    return await this.networkManager.getOverview(subscriptionId, itemId, customerOptions(req));
  }

  /** Installs the Network Manager tooling in the background (it is removed only when the add-on leaves the service). */
  @RequireScopes('network:write')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  @Post('tooling/install')
  @HttpCode(HttpStatus.ACCEPTED)
  async installTooling(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<{ started: boolean }> {
    return await this.networkManager.installTooling(subscriptionId, itemId, customerOptions(req));
  }

  /** Enables the distribution firewall (default deny) with allow rules for the given and the protected ports. */
  @RequireScopes('network:write')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  @Post('firewall/enable')
  @HttpCode(HttpStatus.OK)
  async enableFirewall(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Body() dto: NetworkFirewallEnableDto,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    return await this.networkManager.enableFirewall(subscriptionId, itemId, dto, customerOptions(req));
  }

  /** Disables the active firewall (rules are kept). */
  @RequireScopes('network:write')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  @Post('firewall/disable')
  @HttpCode(HttpStatus.OK)
  async disableFirewall(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    return await this.networkManager.disableFirewall(subscriptionId, itemId, customerOptions(req));
  }

  /** Adds a firewall rule (never blocks SSH or the node agent port). */
  @RequireScopes('network:write')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  @Post('firewall/rules')
  @HttpCode(HttpStatus.OK)
  async createRule(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Body() dto: NetworkFirewallRuleCreateDto,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    return await this.networkManager.createRule(subscriptionId, itemId, dto, customerOptions(req));
  }

  /** Removes a firewall rule created through Decabill (protected rules stay). */
  @RequireScopes('network:write')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  @Delete('firewall/rules/:ruleId')
  @HttpCode(HttpStatus.OK)
  async deleteRule(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Param('ruleId', new ParseUUIDPipe({ version: '4' })) ruleId: string,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    return await this.networkManager.deleteRule(subscriptionId, itemId, ruleId, customerOptions(req));
  }

  /** Adds a secondary address to an interface (kept after reboots). */
  @RequireScopes('network:write')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  @Post('addresses')
  @HttpCode(HttpStatus.OK)
  async addAddress(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Body() dto: NetworkAddressCreateDto,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    return await this.networkManager.addAddress(subscriptionId, itemId, dto, customerOptions(req));
  }

  /** Removes an address added through Decabill. */
  @RequireScopes('network:write')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  @Delete('addresses/:entryId')
  @HttpCode(HttpStatus.OK)
  async removeAddress(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Param('entryId', new ParseUUIDPipe({ version: '4' })) entryId: string,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    return await this.networkManager.removeAddress(subscriptionId, itemId, entryId, customerOptions(req));
  }

  /** Adds a static route (kept after reboots). */
  @RequireScopes('network:write')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  @Post('routes')
  @HttpCode(HttpStatus.OK)
  async addRoute(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Body() dto: NetworkRouteCreateDto,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    return await this.networkManager.addRoute(subscriptionId, itemId, dto, customerOptions(req));
  }

  /** Removes a route added through Decabill. */
  @RequireScopes('network:write')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  @Delete('routes/:entryId')
  @HttpCode(HttpStatus.OK)
  async removeRoute(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Param('entryId', new ParseUUIDPipe({ version: '4' })) entryId: string,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    return await this.networkManager.removeRoute(subscriptionId, itemId, entryId, customerOptions(req));
  }

  /** Turns IPv4 or IPv6 forwarding on or off. */
  @RequireScopes('network:write')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  @Put('forwarding')
  @HttpCode(HttpStatus.OK)
  async setForwarding(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Body() dto: NetworkForwardingDto,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    return await this.networkManager.setForwarding(subscriptionId, itemId, dto, customerOptions(req));
  }

  /** Adds a NAT masquerade rule (source network leaving through an interface). */
  @RequireScopes('network:write')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  @Post('masquerades')
  @HttpCode(HttpStatus.OK)
  async addMasquerade(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Body() dto: NetworkMasqueradeCreateDto,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    return await this.networkManager.addMasquerade(subscriptionId, itemId, dto, customerOptions(req));
  }

  /** Removes a NAT masquerade rule. */
  @RequireScopes('network:write')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  @Delete('masquerades/:entryId')
  @HttpCode(HttpStatus.OK)
  async removeMasquerade(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Param('entryId', new ParseUUIDPipe({ version: '4' })) entryId: string,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    return await this.networkManager.removeMasquerade(subscriptionId, itemId, entryId, customerOptions(req));
  }

  /** Creates a bond of free physical or dummy interfaces (never the primary interface; kept after reboots). */
  @RequireScopes('network:write')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  @Post('bonds')
  @HttpCode(HttpStatus.OK)
  async createBond(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Body() dto: NetworkBondCreateDto,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    return await this.networkManager.createBond(subscriptionId, itemId, dto, customerOptions(req));
  }

  /** Updates a bond created by Decabill (system bonds are read-only). */
  @RequireScopes('network:write')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  @Patch('bonds/:entryId')
  @HttpCode(HttpStatus.OK)
  async updateBond(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Param('entryId', new ParseUUIDPipe({ version: '4' })) entryId: string,
    @Body() dto: NetworkBondUpdateDto,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    return await this.networkManager.updateBond(subscriptionId, itemId, entryId, dto, customerOptions(req));
  }

  /** Removes a bond created by Decabill (refused while addresses, routes, NAT rules or VLANs use it). */
  @RequireScopes('network:write')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  @Delete('bonds/:entryId')
  @HttpCode(HttpStatus.OK)
  async deleteBond(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Param('entryId', new ParseUUIDPipe({ version: '4' })) entryId: string,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    return await this.networkManager.deleteBond(subscriptionId, itemId, entryId, customerOptions(req));
  }

  /** Creates a VLAN on a physical interface, a bond or a Layer-2 tunnel (kept after reboots). */
  @RequireScopes('network:write')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  @Post('vlans')
  @HttpCode(HttpStatus.OK)
  async createVlan(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Body() dto: NetworkVlanCreateDto,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    return await this.networkManager.createVlan(subscriptionId, itemId, dto, customerOptions(req));
  }

  /** Updates a VLAN created by Decabill (system VLANs are read-only). */
  @RequireScopes('network:write')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  @Patch('vlans/:entryId')
  @HttpCode(HttpStatus.OK)
  async updateVlan(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Param('entryId', new ParseUUIDPipe({ version: '4' })) entryId: string,
    @Body() dto: NetworkVlanUpdateDto,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    return await this.networkManager.updateVlan(subscriptionId, itemId, entryId, dto, customerOptions(req));
  }

  /** Removes a VLAN created by Decabill (refused while addresses, routes or NAT rules use it). */
  @RequireScopes('network:write')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  @Delete('vlans/:entryId')
  @HttpCode(HttpStatus.OK)
  async deleteVlan(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Param('entryId', new ParseUUIDPipe({ version: '4' })) entryId: string,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    return await this.networkManager.deleteVlan(subscriptionId, itemId, entryId, customerOptions(req));
  }

  /** Brings an interface up or down (not the primary interface; not kept after reboots). */
  @RequireScopes('network:write')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  @Put('interfaces/:interfaceName/state')
  @HttpCode(HttpStatus.OK)
  async setLinkState(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Param('interfaceName') interfaceName: string,
    @Body() dto: NetworkLinkStateDto,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    return await this.networkManager.setLinkState(subscriptionId, itemId, interfaceName, dto, customerOptions(req));
  }
}

function customerOptions(req?: RequestWithUser): NetworkAccessOptions {
  const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

  if (!userInfo.userId) {
    throw new BadRequestException('User not authenticated');
  }

  return { userId: userInfo.userId, actorUserId: userInfo.userId };
}
