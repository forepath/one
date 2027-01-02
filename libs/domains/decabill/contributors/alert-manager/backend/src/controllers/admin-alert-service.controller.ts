import type { RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, UserRole, UsersRoles } from '@forepath/shared/backend/util-access';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Req,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';

import { ALERT_WRITE_THROTTLE } from '../constants/alert-manager.constants';
import {
  type AlertDatasetDto,
  type AlertRuleDto,
  AlertRuleInputDto,
  type AlertServiceOverviewDto,
  type AlertThresholdDto,
  MuteAlertDto,
  SetAlertEnabledDto,
} from '../dto/alert-manager.dto';
import { AlertOverviewService } from '../services/alert-overview.service';
import { AlertRulesService } from '../services/alert-rules.service';
import { adminActor } from '../utils/alert-actor.utils';

const uuidPipe = new ParseUUIDPipe({ version: '4' });

/** The "Alerts" tab of any service for admins and managers (`alerts:admin`). */
@Controller('admin/billing/subscriptions/:subscriptionId/items/:itemId/alert-manager')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
export class AdminAlertServiceController {
  constructor(
    private readonly overviews: AlertOverviewService,
    private readonly rules: AlertRulesService,
  ) {}

  @Get()
  @RequireScopes('alerts:admin')
  async overview(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<AlertServiceOverviewDto> {
    return await this.overviews.overview(subscriptionId, itemId, adminActor(req));
  }

  /** What rules can look at on this service, with current values (reads the provider). */
  @Get('datasets')
  @RequireScopes('alerts:admin')
  async datasets(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<AlertDatasetDto[]> {
    return await this.overviews.datasetsOf(subscriptionId, itemId, adminActor(req));
  }

  /** Lines for the Monitoring charts; empty without the add-on. */
  @Get('thresholds')
  @RequireScopes('alerts:admin')
  async thresholds(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<AlertThresholdDto[]> {
    return await this.overviews.thresholds(subscriptionId, itemId, adminActor(req));
  }

  @Post('rules')
  @RequireScopes('alerts:admin')
  @Throttle(ALERT_WRITE_THROTTLE)
  async createRule(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Body() dto: AlertRuleInputDto,
    @Req() req?: RequestWithUser,
  ): Promise<AlertRuleDto> {
    return await this.rules.create(subscriptionId, itemId, dto, adminActor(req));
  }

  /** Own rules only; predefined ones and rules of presets are locked. */
  @Put('rules/:ruleId')
  @RequireScopes('alerts:admin')
  @Throttle(ALERT_WRITE_THROTTLE)
  async updateRule(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Param('ruleId', uuidPipe) ruleId: string,
    @Body() dto: AlertRuleInputDto,
    @Req() req?: RequestWithUser,
  ): Promise<AlertRuleDto> {
    return await this.rules.update(subscriptionId, itemId, ruleId, dto, adminActor(req));
  }

  @Delete('rules/:ruleId')
  @RequireScopes('alerts:admin')
  @Throttle(ALERT_WRITE_THROTTLE)
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeRule(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Param('ruleId', uuidPipe) ruleId: string,
    @Req() req?: RequestWithUser,
  ): Promise<void> {
    await this.rules.remove(subscriptionId, itemId, ruleId, adminActor(req));
  }

  /** Works for every rule. */
  @Put('rules/:ruleId/enabled')
  @RequireScopes('alerts:admin')
  @Throttle(ALERT_WRITE_THROTTLE)
  async setRuleEnabled(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Param('ruleId', uuidPipe) ruleId: string,
    @Body() dto: SetAlertEnabledDto,
    @Req() req?: RequestWithUser,
  ): Promise<AlertRuleDto> {
    return await this.rules.setEnabled(subscriptionId, itemId, ruleId, dto.enabled, adminActor(req));
  }

  /** No messages for a while; the rule is still checked. */
  @Put('rules/:ruleId/mute')
  @RequireScopes('alerts:admin')
  @Throttle(ALERT_WRITE_THROTTLE)
  async muteRule(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Param('ruleId', uuidPipe) ruleId: string,
    @Body() dto: MuteAlertDto,
    @Req() req?: RequestWithUser,
  ): Promise<AlertRuleDto> {
    return await this.rules.mute(subscriptionId, itemId, ruleId, dto.minutes, adminActor(req));
  }
}
