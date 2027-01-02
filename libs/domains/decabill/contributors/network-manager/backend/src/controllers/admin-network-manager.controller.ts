import type { RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, UserRole, UsersRoles } from '@forepath/shared/backend/util-access';
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, Req } from '@nestjs/common';

import { uuidPipe } from '../constants/network-routes.constants';
import { NetworkFirewallEnableDto, NetworkFirewallRuleCreateDto } from '../dto/network-firewall.dto';
import type { NetworkChangeResultDto, NetworkManagerOverviewDto } from '../dto/network-overview.dto';
import { NetworkManagerFirewallService } from '../services/network-manager-firewall.service';
import { NetworkManagerOverviewService } from '../services/network-manager-overview.service';
import { NetworkManagerSetupService } from '../services/network-manager-setup.service';
import { adminActor } from '../utils/network-actors.utils';

/** Overview, tooling and firewall of every service for administrators and managers (`network:admin`, always writable). */
@Controller('admin/billing/subscriptions/:subscriptionId/items/:itemId/network-manager')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
export class AdminNetworkManagerController {
  constructor(
    private readonly overview: NetworkManagerOverviewService,
    private readonly setup: NetworkManagerSetupService,
    private readonly firewall: NetworkManagerFirewallService,
  ) {}

  /** Firewall, interfaces, routes, forwarding, NAT and the recent changes of the server (live). */
  @Get()
  @RequireScopes('network:admin')
  async getOverview(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkManagerOverviewDto> {
    return await this.overview.getOverview(subscriptionId, itemId, adminActor(req));
  }

  /** Installs the Network Manager tooling in the background (it is removed only when the add-on leaves the service). */
  @Post('tooling/install')
  @RequireScopes('network:admin')
  @HttpCode(HttpStatus.ACCEPTED)
  async installTooling(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<{ started: boolean }> {
    return await this.setup.installTooling(subscriptionId, itemId, adminActor(req));
  }

  /** Enables the distribution firewall (default deny) with allow rules for the given and the protected ports. */
  @Post('firewall/enable')
  @RequireScopes('network:admin')
  @HttpCode(HttpStatus.OK)
  async enableFirewall(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Body() dto: NetworkFirewallEnableDto,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    return await this.firewall.enableFirewall(subscriptionId, itemId, dto, adminActor(req));
  }

  /** Disables the active firewall (rules are kept). */
  @Post('firewall/disable')
  @RequireScopes('network:admin')
  @HttpCode(HttpStatus.OK)
  async disableFirewall(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    return await this.firewall.disableFirewall(subscriptionId, itemId, adminActor(req));
  }

  /** Adds a firewall rule (never blocks SSH or the node agent port). */
  @Post('firewall/rules')
  @RequireScopes('network:admin')
  @HttpCode(HttpStatus.OK)
  async createRule(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Body() dto: NetworkFirewallRuleCreateDto,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    return await this.firewall.createRule(subscriptionId, itemId, dto, adminActor(req));
  }

  /** Removes a firewall rule created through Decabill (protected rules stay). */
  @Delete('firewall/rules/:ruleId')
  @RequireScopes('network:admin')
  @HttpCode(HttpStatus.OK)
  async deleteRule(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Param('ruleId', uuidPipe) ruleId: string,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    return await this.firewall.deleteRule(subscriptionId, itemId, ruleId, adminActor(req));
  }
}
