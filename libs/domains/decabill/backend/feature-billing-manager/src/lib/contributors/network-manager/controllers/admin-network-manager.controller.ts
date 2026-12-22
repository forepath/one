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
  Req,
} from '@nestjs/common';

import { ensureAdmin, getUserFromRequest, type RequestWithUser } from '../../../utils/billing-access.utils';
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
import { NetworkManagerService } from '../services/network-manager.service';

/** Network Manager of every service for admins and managers (`network:admin`; always writable). */
@Controller('admin/billing/subscriptions/:subscriptionId/items/:itemId/network-manager')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
export class AdminNetworkManagerController {
  constructor(private readonly networkManager: NetworkManagerService) {}

  /** Firewall, interfaces, routes, forwarding, NAT and the recent changes of the server (live). */
  @Get()
  @RequireScopes('network:admin')
  async getOverview(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkManagerOverviewDto> {
    const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

    ensureAdmin(userInfo);

    return await this.networkManager.getOverview(subscriptionId, itemId, {
      asAdmin: true,
      actorUserId: userInfo.userId,
    });
  }

  /** Installs the Network Manager tooling in the background (it is removed only when the add-on leaves the service). */
  @Post('tooling/install')
  @RequireScopes('network:admin')
  @HttpCode(HttpStatus.ACCEPTED)
  async installTooling(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<{ started: boolean }> {
    const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

    ensureAdmin(userInfo);

    return await this.networkManager.installTooling(subscriptionId, itemId, {
      asAdmin: true,
      actorUserId: userInfo.userId,
    });
  }

  /** Enables the distribution firewall (default deny) with allow rules for the given and the protected ports. */
  @Post('firewall/enable')
  @RequireScopes('network:admin')
  @HttpCode(HttpStatus.OK)
  async enableFirewall(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Body() dto: NetworkFirewallEnableDto,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

    ensureAdmin(userInfo);

    return await this.networkManager.enableFirewall(subscriptionId, itemId, dto, {
      asAdmin: true,
      actorUserId: userInfo.userId,
    });
  }

  /** Disables the active firewall (rules are kept). */
  @Post('firewall/disable')
  @RequireScopes('network:admin')
  @HttpCode(HttpStatus.OK)
  async disableFirewall(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

    ensureAdmin(userInfo);

    return await this.networkManager.disableFirewall(subscriptionId, itemId, {
      asAdmin: true,
      actorUserId: userInfo.userId,
    });
  }

  /** Adds a firewall rule (never blocks SSH or the node agent port). */
  @Post('firewall/rules')
  @RequireScopes('network:admin')
  @HttpCode(HttpStatus.OK)
  async createRule(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Body() dto: NetworkFirewallRuleCreateDto,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

    ensureAdmin(userInfo);

    return await this.networkManager.createRule(subscriptionId, itemId, dto, {
      asAdmin: true,
      actorUserId: userInfo.userId,
    });
  }

  /** Removes a firewall rule created through Decabill (protected rules stay). */
  @Delete('firewall/rules/:ruleId')
  @RequireScopes('network:admin')
  @HttpCode(HttpStatus.OK)
  async deleteRule(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Param('ruleId', new ParseUUIDPipe({ version: '4' })) ruleId: string,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

    ensureAdmin(userInfo);

    return await this.networkManager.deleteRule(subscriptionId, itemId, ruleId, {
      asAdmin: true,
      actorUserId: userInfo.userId,
    });
  }

  /** Adds a secondary address to an interface (kept after reboots). */
  @Post('addresses')
  @RequireScopes('network:admin')
  @HttpCode(HttpStatus.OK)
  async addAddress(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Body() dto: NetworkAddressCreateDto,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

    ensureAdmin(userInfo);

    return await this.networkManager.addAddress(subscriptionId, itemId, dto, {
      asAdmin: true,
      actorUserId: userInfo.userId,
    });
  }

  /** Removes an address added through Decabill. */
  @Delete('addresses/:entryId')
  @RequireScopes('network:admin')
  @HttpCode(HttpStatus.OK)
  async removeAddress(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Param('entryId', new ParseUUIDPipe({ version: '4' })) entryId: string,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

    ensureAdmin(userInfo);

    return await this.networkManager.removeAddress(subscriptionId, itemId, entryId, {
      asAdmin: true,
      actorUserId: userInfo.userId,
    });
  }

  /** Adds a static route (kept after reboots). */
  @Post('routes')
  @RequireScopes('network:admin')
  @HttpCode(HttpStatus.OK)
  async addRoute(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Body() dto: NetworkRouteCreateDto,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

    ensureAdmin(userInfo);

    return await this.networkManager.addRoute(subscriptionId, itemId, dto, {
      asAdmin: true,
      actorUserId: userInfo.userId,
    });
  }

  /** Removes a route added through Decabill. */
  @Delete('routes/:entryId')
  @RequireScopes('network:admin')
  @HttpCode(HttpStatus.OK)
  async removeRoute(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Param('entryId', new ParseUUIDPipe({ version: '4' })) entryId: string,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

    ensureAdmin(userInfo);

    return await this.networkManager.removeRoute(subscriptionId, itemId, entryId, {
      asAdmin: true,
      actorUserId: userInfo.userId,
    });
  }

  /** Turns IPv4 or IPv6 forwarding on or off. */
  @Put('forwarding')
  @RequireScopes('network:admin')
  @HttpCode(HttpStatus.OK)
  async setForwarding(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Body() dto: NetworkForwardingDto,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

    ensureAdmin(userInfo);

    return await this.networkManager.setForwarding(subscriptionId, itemId, dto, {
      asAdmin: true,
      actorUserId: userInfo.userId,
    });
  }

  /** Adds a NAT masquerade rule (source network leaving through an interface). */
  @Post('masquerades')
  @RequireScopes('network:admin')
  @HttpCode(HttpStatus.OK)
  async addMasquerade(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Body() dto: NetworkMasqueradeCreateDto,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

    ensureAdmin(userInfo);

    return await this.networkManager.addMasquerade(subscriptionId, itemId, dto, {
      asAdmin: true,
      actorUserId: userInfo.userId,
    });
  }

  /** Removes a NAT masquerade rule. */
  @Delete('masquerades/:entryId')
  @RequireScopes('network:admin')
  @HttpCode(HttpStatus.OK)
  async removeMasquerade(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Param('entryId', new ParseUUIDPipe({ version: '4' })) entryId: string,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

    ensureAdmin(userInfo);

    return await this.networkManager.removeMasquerade(subscriptionId, itemId, entryId, {
      asAdmin: true,
      actorUserId: userInfo.userId,
    });
  }

  /** Creates a bond of free physical or dummy interfaces (never the primary interface; kept after reboots). */
  @Post('bonds')
  @RequireScopes('network:admin')
  @HttpCode(HttpStatus.OK)
  async createBond(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Body() dto: NetworkBondCreateDto,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

    ensureAdmin(userInfo);

    return await this.networkManager.createBond(subscriptionId, itemId, dto, {
      asAdmin: true,
      actorUserId: userInfo.userId,
    });
  }

  /** Updates a bond created by Decabill (system bonds are read-only). */
  @Patch('bonds/:entryId')
  @RequireScopes('network:admin')
  @HttpCode(HttpStatus.OK)
  async updateBond(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Param('entryId', new ParseUUIDPipe({ version: '4' })) entryId: string,
    @Body() dto: NetworkBondUpdateDto,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

    ensureAdmin(userInfo);

    return await this.networkManager.updateBond(subscriptionId, itemId, entryId, dto, {
      asAdmin: true,
      actorUserId: userInfo.userId,
    });
  }

  /** Removes a bond created by Decabill (refused while addresses, routes, NAT rules or VLANs use it). */
  @Delete('bonds/:entryId')
  @RequireScopes('network:admin')
  @HttpCode(HttpStatus.OK)
  async deleteBond(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Param('entryId', new ParseUUIDPipe({ version: '4' })) entryId: string,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

    ensureAdmin(userInfo);

    return await this.networkManager.deleteBond(subscriptionId, itemId, entryId, {
      asAdmin: true,
      actorUserId: userInfo.userId,
    });
  }

  /** Creates a VLAN on a physical interface, a bond or a Layer-2 tunnel (kept after reboots). */
  @Post('vlans')
  @RequireScopes('network:admin')
  @HttpCode(HttpStatus.OK)
  async createVlan(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Body() dto: NetworkVlanCreateDto,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

    ensureAdmin(userInfo);

    return await this.networkManager.createVlan(subscriptionId, itemId, dto, {
      asAdmin: true,
      actorUserId: userInfo.userId,
    });
  }

  /** Updates a VLAN created by Decabill (system VLANs are read-only). */
  @Patch('vlans/:entryId')
  @RequireScopes('network:admin')
  @HttpCode(HttpStatus.OK)
  async updateVlan(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Param('entryId', new ParseUUIDPipe({ version: '4' })) entryId: string,
    @Body() dto: NetworkVlanUpdateDto,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

    ensureAdmin(userInfo);

    return await this.networkManager.updateVlan(subscriptionId, itemId, entryId, dto, {
      asAdmin: true,
      actorUserId: userInfo.userId,
    });
  }

  /** Removes a VLAN created by Decabill (refused while addresses, routes or NAT rules use it). */
  @Delete('vlans/:entryId')
  @RequireScopes('network:admin')
  @HttpCode(HttpStatus.OK)
  async deleteVlan(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Param('entryId', new ParseUUIDPipe({ version: '4' })) entryId: string,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

    ensureAdmin(userInfo);

    return await this.networkManager.deleteVlan(subscriptionId, itemId, entryId, {
      asAdmin: true,
      actorUserId: userInfo.userId,
    });
  }

  /** Brings an interface up or down (not the primary interface; not kept after reboots). */
  @Put('interfaces/:interfaceName/state')
  @RequireScopes('network:admin')
  @HttpCode(HttpStatus.OK)
  async setLinkState(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Param('interfaceName') interfaceName: string,
    @Body() dto: NetworkLinkStateDto,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

    ensureAdmin(userInfo);

    return await this.networkManager.setLinkState(subscriptionId, itemId, interfaceName, dto, {
      asAdmin: true,
      actorUserId: userInfo.userId,
    });
  }
}
