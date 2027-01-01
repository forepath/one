import { ensureAdmin, getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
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
import { Throttle } from '@nestjs/throttler';

import {
  NetworkIpsAddressDto,
  type NetworkIpsBlockResultDto,
  NetworkIpsEnableDto,
  NetworkIpsSettingsDto,
  type NetworkIpsStateDto,
} from '../dto/network-ips.dto';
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
import {
  AssignServicePresetDto,
  NetworkPresetOverridesDto,
  type NetworkServicePresetDto,
  type NetworkServicePresetsDto,
} from '../dto/network-presets.dto';
import { NetworkManagerIpsService } from '../services/network-manager-ips.service';
import { NetworkManagerPresetsService } from '../services/network-manager-presets.service';
import { NetworkManagerService } from '../services/network-manager.service';

import { adminActor, uuidPipe } from './network-controller.utils';
import { NETWORK_MANAGER_WRITE_THROTTLE } from './network-manager.controller';

/** Network Manager of every service for admins and managers (`network:admin`; always writable). */
@Controller('admin/billing/subscriptions/:subscriptionId/items/:itemId/network-manager')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
export class AdminNetworkManagerController {
  constructor(
    private readonly networkManager: NetworkManagerService,
    private readonly ips: NetworkManagerIpsService,
    private readonly presets: NetworkManagerPresetsService,
  ) {}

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

  /** IDS / IPS of the server: settings and, while it is on, the blocked addresses (live, never stored). */
  @Get('ips')
  @RequireScopes('network:admin')
  async getIps(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkIpsStateDto> {
    return await this.ips.getState(subscriptionId, itemId, adminActor(req));
  }

  /** Installs and starts IDS / IPS in the background (an existing Fail2Ban setup keeps its jails). */
  @Post('ips/enable')
  @RequireScopes('network:admin')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  @HttpCode(HttpStatus.ACCEPTED)
  async enableIps(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Body() dto: NetworkIpsEnableDto,
    @Req() req?: RequestWithUser,
  ): Promise<{ started: boolean }> {
    return await this.ips.enable(subscriptionId, itemId, dto, adminActor(req));
  }

  /** Removes IDS / IPS and its blocks in the background; an IDS / IPS preset is detached. */
  @Post('ips/disable')
  @RequireScopes('network:admin')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  @HttpCode(HttpStatus.ACCEPTED)
  async disableIps(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<{ started: boolean }> {
    return await this.ips.disable(subscriptionId, itemId, adminActor(req));
  }

  /** Mode, protections and allowlist (with a preset: the allowlist only). */
  @Put('ips/settings')
  @RequireScopes('network:admin')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  async updateIps(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Body() dto: NetworkIpsSettingsDto,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    return await this.ips.updateSettings(subscriptionId, itemId, dto, adminActor(req));
  }

  /** Blocks one address until it is unblocked (never one that is needed to reach the server). */
  @Post('ips/block')
  @RequireScopes('network:admin')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  @HttpCode(HttpStatus.OK)
  async blockAddress(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Body() dto: NetworkIpsAddressDto,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkIpsBlockResultDto> {
    return await this.ips.block(subscriptionId, itemId, dto.address, adminActor(req));
  }

  /** Unblocks one address in every protection. */
  @Post('ips/unblock')
  @RequireScopes('network:admin')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  @HttpCode(HttpStatus.OK)
  async unblockAddress(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Body() dto: NetworkIpsAddressDto,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkIpsBlockResultDto> {
    return await this.ips.unblock(subscriptionId, itemId, dto.address, adminActor(req));
  }

  /** Presets of the service and the ones that can be added. */
  @Get('presets')
  @RequireScopes('network:admin')
  async getPresets(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkServicePresetsDto> {
    return await this.presets.servicePresets(subscriptionId, itemId, adminActor(req));
  }

  /** Adds a preset (firewall rules at once, IDS / IPS in the background). */
  @Post('presets')
  @RequireScopes('network:admin')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  @HttpCode(HttpStatus.OK)
  async assignPreset(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Body() dto: AssignServicePresetDto,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkServicePresetDto> {
    return await this.presets.assignToService(subscriptionId, itemId, dto.presetId, adminActor(req));
  }

  /** Switches rules or protections of the preset on or off for this service only. */
  @Put('presets/:assignmentId/overrides')
  @RequireScopes('network:admin')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  async setPresetOverrides(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Param('assignmentId', uuidPipe) assignmentId: string,
    @Body() dto: NetworkPresetOverridesDto,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkServicePresetDto> {
    return await this.presets.setOverrides(subscriptionId, itemId, assignmentId, dto.overrides, adminActor(req));
  }

  /** Brings the service to the newest version of the preset (confirms an update, or tries again). */
  @Post('presets/:assignmentId/update')
  @RequireScopes('network:admin')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  @HttpCode(HttpStatus.OK)
  async updatePreset(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Param('assignmentId', uuidPipe) assignmentId: string,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkServicePresetDto> {
    return await this.presets.updateService(subscriptionId, itemId, assignmentId, adminActor(req));
  }

  /** Detaches the preset; its rules and settings stay as own ones of the service. */
  @Delete('presets/:assignmentId')
  @RequireScopes('network:admin')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  @HttpCode(HttpStatus.NO_CONTENT)
  async detachPreset(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Param('assignmentId', uuidPipe) assignmentId: string,
    @Req() req?: RequestWithUser,
  ): Promise<void> {
    await this.presets.detach(subscriptionId, itemId, assignmentId, adminActor(req));
  }
}
