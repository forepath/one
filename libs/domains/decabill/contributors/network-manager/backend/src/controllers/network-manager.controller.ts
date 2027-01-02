import type { RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, SignedIn } from '@forepath/shared/backend/util-access';
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';

import { NETWORK_MANAGER_WRITE_THROTTLE, uuidPipe } from '../constants/network-routes.constants';
import { NetworkFirewallEnableDto, NetworkFirewallRuleCreateDto } from '../dto/network-firewall.dto';
import type { NetworkChangeResultDto, NetworkManagerOverviewDto } from '../dto/network-overview.dto';
import { NetworkManagerFirewallService } from '../services/network-manager-firewall.service';
import { NetworkManagerOverviewService } from '../services/network-manager-overview.service';
import { NetworkManagerSetupService } from '../services/network-manager-setup.service';
import { customerActor } from '../utils/network-actors.utils';

/**
 * Overview, tooling and firewall of the caller's own services (`network:read` for the overview, `network:write` for
 * changes). The catalog add-on may make it read-only for customers. Every change is audited as
 * `network_manager.<type>.<action>` and published as `addon.action_performed`, confirmed ones as `network_change.applied`.
 */
@SignedIn()
@Controller('subscriptions/:subscriptionId/items/:itemId/network-manager')
export class NetworkManagerController {
  constructor(
    private readonly overview: NetworkManagerOverviewService,
    private readonly setup: NetworkManagerSetupService,
    private readonly firewall: NetworkManagerFirewallService,
  ) {}

  /** Firewall, interfaces, routes, forwarding, NAT and the recent changes of the server (live). */
  @RequireScopes('network:read')
  @Get()
  async getOverview(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkManagerOverviewDto> {
    return await this.overview.getOverview(subscriptionId, itemId, customerActor(req));
  }

  /** Installs the Network Manager tooling in the background (it is removed only when the add-on leaves the service). */
  @RequireScopes('network:write')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  @Post('tooling/install')
  @HttpCode(HttpStatus.ACCEPTED)
  async installTooling(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<{ started: boolean }> {
    return await this.setup.installTooling(subscriptionId, itemId, customerActor(req));
  }

  /** Enables the distribution firewall (default deny) with allow rules for the given and the protected ports. */
  @RequireScopes('network:write')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  @Post('firewall/enable')
  @HttpCode(HttpStatus.OK)
  async enableFirewall(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Body() dto: NetworkFirewallEnableDto,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    return await this.firewall.enableFirewall(subscriptionId, itemId, dto, customerActor(req));
  }

  /** Disables the active firewall (rules are kept). */
  @RequireScopes('network:write')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  @Post('firewall/disable')
  @HttpCode(HttpStatus.OK)
  async disableFirewall(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    return await this.firewall.disableFirewall(subscriptionId, itemId, customerActor(req));
  }

  /** Adds a firewall rule (never blocks SSH or the node agent port). */
  @RequireScopes('network:write')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  @Post('firewall/rules')
  @HttpCode(HttpStatus.OK)
  async createRule(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Body() dto: NetworkFirewallRuleCreateDto,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    return await this.firewall.createRule(subscriptionId, itemId, dto, customerActor(req));
  }

  /** Removes a firewall rule created through Decabill (protected rules stay). */
  @RequireScopes('network:write')
  @Throttle(NETWORK_MANAGER_WRITE_THROTTLE)
  @Delete('firewall/rules/:ruleId')
  @HttpCode(HttpStatus.OK)
  async deleteRule(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Param('ruleId', uuidPipe) ruleId: string,
    @Req() req?: RequestWithUser,
  ): Promise<NetworkChangeResultDto> {
    return await this.firewall.deleteRule(subscriptionId, itemId, ruleId, customerActor(req));
  }
}
