import { ensureAdmin, getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, UserRole, UsersRoles } from '@forepath/identity/backend';
import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Put, Req } from '@nestjs/common';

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

/** Antivirus of any service (admins and managers). */
@Controller('admin/billing/subscriptions/:subscriptionId/items/:itemId/antivirus')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
export class AdminAntivirusController {
  constructor(private readonly antivirusService: AntivirusService) {}

  @Get('')
  @RequireScopes('antivirus:admin')
  async getOverview(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<AntivirusOverviewDto> {
    return await this.antivirusService.getOverview(subscriptionId, itemId, adminOptions(req));
  }

  @Get('scans/:scanId')
  @RequireScopes('antivirus:admin')
  async getScan(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Param('scanId', new ParseUUIDPipe({ version: '4' })) scanId: string,
    @Req() req?: RequestWithUser,
  ): Promise<AntivirusScanDetailDto> {
    return await this.antivirusService.getScan(subscriptionId, itemId, scanId, adminOptions(req));
  }

  @Post('scans')
  @RequireScopes('antivirus:admin')
  @HttpCode(HttpStatus.OK)
  async startScan(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Body() body: AntivirusStartScanDto,
    @Req() req?: RequestWithUser,
  ): Promise<AntivirusScanDto> {
    return await this.antivirusService.startScan(subscriptionId, itemId, body, adminOptions(req));
  }

  @Post('scans/:scanId/cancel')
  @RequireScopes('antivirus:admin')
  @HttpCode(HttpStatus.OK)
  async cancelScan(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Param('scanId', new ParseUUIDPipe({ version: '4' })) scanId: string,
    @Req() req?: RequestWithUser,
  ): Promise<AntivirusActionResponseDto> {
    return await this.antivirusService.cancelScan(subscriptionId, itemId, scanId, adminOptions(req));
  }

  @Post('scans/:scanId/findings/:findingId/:action')
  @RequireScopes('antivirus:admin')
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
      adminOptions(req),
    );
  }

  @Get('quarantine')
  @RequireScopes('antivirus:admin')
  async listQuarantine(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<AntivirusQuarantineResponseDto> {
    return await this.antivirusService.listQuarantine(subscriptionId, itemId, adminOptions(req));
  }

  @Post('quarantine/:entryId/:action')
  @RequireScopes('antivirus:admin')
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
      adminOptions(req),
    );
  }

  @Post('signatures/update')
  @RequireScopes('antivirus:admin')
  @HttpCode(HttpStatus.OK)
  async updateSignatures(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<AntivirusSignatureUpdateResponseDto> {
    return await this.antivirusService.updateSignatures(subscriptionId, itemId, adminOptions(req));
  }

  @Put('schedule')
  @RequireScopes('antivirus:admin')
  async setSchedule(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Body() body: AntivirusScheduleDto,
    @Req() req?: RequestWithUser,
  ): Promise<AntivirusActionResponseDto> {
    return await this.antivirusService.setSchedule(subscriptionId, itemId, body, adminOptions(req));
  }

  @Put('settings')
  @RequireScopes('antivirus:admin')
  async updateSettings(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Body() body: AntivirusSettingsDto,
    @Req() req?: RequestWithUser,
  ): Promise<AntivirusActionResponseDto> {
    return await this.antivirusService.updateSettings(subscriptionId, itemId, body, adminOptions(req));
  }

  @Post('install')
  @RequireScopes('antivirus:admin')
  @HttpCode(HttpStatus.OK)
  async install(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<AntivirusSetupResponseDto> {
    return await this.antivirusService.install(subscriptionId, itemId, adminOptions(req));
  }
}

function adminOptions(req?: RequestWithUser): { asAdmin: true; actorUserId?: string } {
  const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

  ensureAdmin(userInfo);

  return { asAdmin: true, ...(userInfo.userId ? { actorUserId: userInfo.userId } : {}) };
}
