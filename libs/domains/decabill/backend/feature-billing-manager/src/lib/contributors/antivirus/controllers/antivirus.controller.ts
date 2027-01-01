import { getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, SignedIn } from '@forepath/identity/backend';
import {
  BadRequestException,
  Body,
  Controller,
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

import {
  type AntivirusActionResponseDto,
  type AntivirusOverviewDto,
  type AntivirusQuarantineResponseDto,
  type AntivirusScanDetailDto,
  type AntivirusScanDto,
  AntivirusScheduleDto,
  AntivirusSettingsDto,
  type AntivirusSetupResponseDto,
  type AntivirusSignatureUpdateResponseDto,
  AntivirusStartScanDto,
} from '../dto/antivirus.dto';
import { AntivirusService } from '../services/antivirus.service';

import { parseFindingAction, parseQuarantineAction } from './antivirus-controller.utils';

/** Writes start jobs on the host (scans, installs, signature updates): same limit as the Container Manager. */
export const ANTIVIRUS_WRITE_THROTTLE = { default: { limit: 30, ttl: 60_000 } };

/**
 * Antivirus of a customer's own service (ClamAV): status, scans, findings, quarantine, schedule and setup. Every write
 * is audited as `antivirus.<resource>.<action>` and announced with the `addon.action_performed` webhook.
 */
@SignedIn()
@Controller('subscriptions/:subscriptionId/items/:itemId/antivirus')
export class AntivirusController {
  constructor(private readonly antivirusService: AntivirusService) {}

  @RequireScopes('antivirus:read')
  @Get('')
  async getOverview(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<AntivirusOverviewDto> {
    return await this.antivirusService.getOverview(subscriptionId, itemId, customerOptions(req));
  }

  @RequireScopes('antivirus:read')
  @Get('scans/:scanId')
  async getScan(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Param('scanId', new ParseUUIDPipe({ version: '4' })) scanId: string,
    @Req() req?: RequestWithUser,
  ): Promise<AntivirusScanDetailDto> {
    return await this.antivirusService.getScan(subscriptionId, itemId, scanId, customerOptions(req));
  }

  @RequireScopes('antivirus:write')
  @Throttle(ANTIVIRUS_WRITE_THROTTLE)
  @Post('scans')
  @HttpCode(HttpStatus.OK)
  async startScan(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Body() body: AntivirusStartScanDto,
    @Req() req?: RequestWithUser,
  ): Promise<AntivirusScanDto> {
    return await this.antivirusService.startScan(subscriptionId, itemId, body, customerOptions(req));
  }

  @RequireScopes('antivirus:write')
  @Throttle(ANTIVIRUS_WRITE_THROTTLE)
  @Post('scans/:scanId/cancel')
  @HttpCode(HttpStatus.OK)
  async cancelScan(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Param('scanId', new ParseUUIDPipe({ version: '4' })) scanId: string,
    @Req() req?: RequestWithUser,
  ): Promise<AntivirusActionResponseDto> {
    return await this.antivirusService.cancelScan(subscriptionId, itemId, scanId, customerOptions(req));
  }

  @RequireScopes('antivirus:write')
  @Throttle(ANTIVIRUS_WRITE_THROTTLE)
  @Post('scans/:scanId/findings/:findingId/:action')
  @HttpCode(HttpStatus.OK)
  async handleFinding(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Param('scanId', new ParseUUIDPipe({ version: '4' })) scanId: string,
    @Param('findingId', new ParseUUIDPipe({ version: '4' })) findingId: string,
    @Param('action') action: string,
    @Req() req?: RequestWithUser,
  ): Promise<AntivirusActionResponseDto> {
    return await this.antivirusService.handleFinding(
      subscriptionId,
      itemId,
      scanId,
      findingId,
      parseFindingAction(action),
      customerOptions(req),
    );
  }

  @RequireScopes('antivirus:read')
  @Get('quarantine')
  async listQuarantine(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<AntivirusQuarantineResponseDto> {
    return await this.antivirusService.listQuarantine(subscriptionId, itemId, customerOptions(req));
  }

  @RequireScopes('antivirus:write')
  @Throttle(ANTIVIRUS_WRITE_THROTTLE)
  @Post('quarantine/:entryId/:action')
  @HttpCode(HttpStatus.OK)
  async handleQuarantineEntry(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Param('entryId', new ParseUUIDPipe({ version: '4' })) entryId: string,
    @Param('action') action: string,
    @Req() req?: RequestWithUser,
  ): Promise<AntivirusActionResponseDto> {
    return await this.antivirusService.handleQuarantineEntry(
      subscriptionId,
      itemId,
      entryId,
      parseQuarantineAction(action),
      customerOptions(req),
    );
  }

  @RequireScopes('antivirus:write')
  @Throttle(ANTIVIRUS_WRITE_THROTTLE)
  @Post('signatures/update')
  @HttpCode(HttpStatus.OK)
  async updateSignatures(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<AntivirusSignatureUpdateResponseDto> {
    return await this.antivirusService.updateSignatures(subscriptionId, itemId, customerOptions(req));
  }

  @RequireScopes('antivirus:write')
  @Throttle(ANTIVIRUS_WRITE_THROTTLE)
  @Put('schedule')
  async setSchedule(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Body() body: AntivirusScheduleDto,
    @Req() req?: RequestWithUser,
  ): Promise<AntivirusActionResponseDto> {
    return await this.antivirusService.setSchedule(subscriptionId, itemId, body, customerOptions(req));
  }

  @RequireScopes('antivirus:write')
  @Throttle(ANTIVIRUS_WRITE_THROTTLE)
  @Put('settings')
  async updateSettings(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Body() body: AntivirusSettingsDto,
    @Req() req?: RequestWithUser,
  ): Promise<AntivirusActionResponseDto> {
    return await this.antivirusService.updateSettings(subscriptionId, itemId, body, customerOptions(req));
  }

  @RequireScopes('antivirus:write')
  @Throttle(ANTIVIRUS_WRITE_THROTTLE)
  @Post('install')
  @HttpCode(HttpStatus.OK)
  async install(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<AntivirusSetupResponseDto> {
    return await this.antivirusService.install(subscriptionId, itemId, customerOptions(req));
  }
}

function customerOptions(req?: RequestWithUser): { userId: string } {
  const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

  if (!userInfo.userId) {
    throw new BadRequestException('User not authenticated');
  }

  return { userId: userInfo.userId };
}
