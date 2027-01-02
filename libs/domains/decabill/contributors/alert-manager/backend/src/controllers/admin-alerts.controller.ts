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
  Query,
  Req,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';

import { ALERT_SEND_THROTTLE, ALERT_WRITE_THROTTLE } from '../constants/alert-manager.constants';
import {
  type AlertChannelDto,
  type AlertIncidentListDto,
  AlertIncidentQueryDto,
  AlertOwnerQueryDto,
  type AlertPresetDto,
  AlertPresetInputDto,
  type AlertServiceRowDto,
  AssignAlertPresetServicesDto,
  ConfirmAlertChannelDto,
  CreateAlertChannelDto,
  RemoveAlertPresetQueryDto,
  UpdateAlertChannelDto,
} from '../dto/alert-manager.dto';
import { AlertChannelsService } from '../services/alert-channels.service';
import { AlertIncidentsService } from '../services/alert-incidents.service';
import { AlertPresetsService } from '../services/alert-presets.service';
import { adminActor } from '../utils/alert-actor.utils';

const uuidPipe = new ParseUUIDPipe({ version: '4' });

/** Alert channels, presets and history of all customers, and presets provided to everyone (`alerts:admin`). */
@Controller('admin/billing/contributor/addon/alert-manager')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
export class AdminAlertsController {
  constructor(
    private readonly channels: AlertChannelsService,
    private readonly incidents: AlertIncidentsService,
    private readonly presets: AlertPresetsService,
  ) {}

  /** Services with the add-on: filters, and where presets can be used. */
  @Get('services')
  @RequireScopes('alerts:admin')
  async listServices(@Query() query: AlertOwnerQueryDto, @Req() req?: RequestWithUser): Promise<AlertServiceRowDto[]> {
    return await this.presets.listServices(adminActor(req), query.userId);
  }

  /** History of all services, newest first. */
  @Get('incidents')
  @RequireScopes('alerts:admin')
  async listIncidents(
    @Query() query: AlertIncidentQueryDto,
    @Req() req?: RequestWithUser,
  ): Promise<AlertIncidentListDto> {
    return await this.incidents.list(adminActor(req), query);
  }

  @Get('channels')
  @RequireScopes('alerts:admin')
  async listChannels(@Query() query: AlertOwnerQueryDto, @Req() req?: RequestWithUser): Promise<AlertChannelDto[]> {
    return await this.channels.list(adminActor(req), query.userId);
  }

  /** Email addresses get a code by email first; webhooks return their signing secret once. */
  @Post('channels')
  @RequireScopes('alerts:admin')
  @Throttle(ALERT_SEND_THROTTLE)
  async createChannel(@Body() dto: CreateAlertChannelDto, @Req() req?: RequestWithUser): Promise<AlertChannelDto> {
    return await this.channels.create(dto, adminActor(req));
  }

  /** Omitted values stay; a changed email address has to be confirmed again. */
  @Put('channels/:id')
  @RequireScopes('alerts:admin')
  @Throttle(ALERT_SEND_THROTTLE)
  async updateChannel(
    @Param('id', uuidPipe) id: string,
    @Body() dto: UpdateAlertChannelDto,
    @Req() req?: RequestWithUser,
  ): Promise<AlertChannelDto> {
    return await this.channels.update(id, dto, adminActor(req));
  }

  @Delete('channels/:id')
  @RequireScopes('alerts:admin')
  @Throttle(ALERT_WRITE_THROTTLE)
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeChannel(@Param('id', uuidPipe) id: string, @Req() req?: RequestWithUser): Promise<void> {
    await this.channels.remove(id, adminActor(req));
  }

  @Post('channels/:id/default')
  @RequireScopes('alerts:admin')
  @Throttle(ALERT_WRITE_THROTTLE)
  @HttpCode(HttpStatus.OK)
  async setDefaultChannel(@Param('id', uuidPipe) id: string, @Req() req?: RequestWithUser): Promise<AlertChannelDto> {
    return await this.channels.setDefault(id, adminActor(req));
  }

  @Post('channels/:id/code')
  @RequireScopes('alerts:admin')
  @Throttle(ALERT_SEND_THROTTLE)
  @HttpCode(HttpStatus.OK)
  async requestChannelCode(@Param('id', uuidPipe) id: string, @Req() req?: RequestWithUser): Promise<AlertChannelDto> {
    return await this.channels.requestCode(id, adminActor(req));
  }

  @Post('channels/:id/confirm')
  @RequireScopes('alerts:admin')
  @Throttle(ALERT_WRITE_THROTTLE)
  @HttpCode(HttpStatus.OK)
  async confirmChannel(
    @Param('id', uuidPipe) id: string,
    @Body() dto: ConfirmAlertChannelDto,
    @Req() req?: RequestWithUser,
  ): Promise<AlertChannelDto> {
    return await this.channels.confirm(id, dto.code, adminActor(req));
  }

  /** New signing secret of a webhook, returned once; the old one ends at once. */
  @Post('channels/:id/secret')
  @RequireScopes('alerts:admin')
  @Throttle(ALERT_WRITE_THROTTLE)
  @HttpCode(HttpStatus.OK)
  async rotateChannelSecret(@Param('id', uuidPipe) id: string, @Req() req?: RequestWithUser): Promise<AlertChannelDto> {
    return await this.channels.rotateSecret(id, adminActor(req));
  }

  /** Queues a test message; the result shows as the last delivery of the channel. */
  @Post('channels/:id/test')
  @RequireScopes('alerts:admin')
  @Throttle(ALERT_SEND_THROTTLE)
  @HttpCode(HttpStatus.ACCEPTED)
  async testChannel(@Param('id', uuidPipe) id: string, @Req() req?: RequestWithUser): Promise<void> {
    await this.channels.test(id, adminActor(req));
  }

  @Get('presets')
  @RequireScopes('alerts:admin')
  async listPresets(@Query() query: AlertOwnerQueryDto, @Req() req?: RequestWithUser): Promise<AlertPresetDto[]> {
    return await this.presets.list(adminActor(req), query.userId);
  }

  @Post('presets')
  @RequireScopes('alerts:admin')
  @Throttle(ALERT_WRITE_THROTTLE)
  async createPreset(@Body() dto: AlertPresetInputDto, @Req() req?: RequestWithUser): Promise<AlertPresetDto> {
    return await this.presets.create(dto, adminActor(req));
  }

  @Get('presets/:id')
  @RequireScopes('alerts:admin')
  async getPreset(@Param('id', uuidPipe) id: string, @Req() req?: RequestWithUser): Promise<AlertPresetDto> {
    return await this.presets.get(id, adminActor(req));
  }

  /** Reaches every service that uses the preset, except the ones with own switches. */
  @Put('presets/:id')
  @RequireScopes('alerts:admin')
  @Throttle(ALERT_WRITE_THROTTLE)
  async updatePreset(
    @Param('id', uuidPipe) id: string,
    @Body() dto: AlertPresetInputDto,
    @Req() req?: RequestWithUser,
  ): Promise<AlertPresetDto> {
    return await this.presets.update(id, dto, adminActor(req));
  }

  /** Services keep the rules as their own unless `keepRules=false`. */
  @Delete('presets/:id')
  @RequireScopes('alerts:admin')
  @Throttle(ALERT_WRITE_THROTTLE)
  @HttpCode(HttpStatus.NO_CONTENT)
  async removePreset(
    @Param('id', uuidPipe) id: string,
    @Query() query: RemoveAlertPresetQueryDto,
    @Req() req?: RequestWithUser,
  ): Promise<void> {
    await this.presets.remove(id, adminActor(req), query.keepRules !== 'false');
  }

  @Post('presets/:id/services')
  @RequireScopes('alerts:admin')
  @Throttle(ALERT_WRITE_THROTTLE)
  @HttpCode(HttpStatus.OK)
  async assignPreset(
    @Param('id', uuidPipe) id: string,
    @Body() dto: AssignAlertPresetServicesDto,
    @Req() req?: RequestWithUser,
  ): Promise<AlertPresetDto> {
    return await this.presets.assign(id, dto.itemIds, adminActor(req));
  }

  /** Applies the waiting update of the preset to one service. */
  @Post('presets/:id/services/:itemId/update')
  @RequireScopes('alerts:admin')
  @Throttle(ALERT_WRITE_THROTTLE)
  @HttpCode(HttpStatus.OK)
  async confirmPresetUpdate(
    @Param('id', uuidPipe) id: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<AlertPresetDto> {
    return await this.presets.confirmUpdate(id, itemId, adminActor(req));
  }

  /** The service keeps the rules as its own unless `keepRules=false`. */
  @Delete('presets/:id/services/:itemId')
  @RequireScopes('alerts:admin')
  @Throttle(ALERT_WRITE_THROTTLE)
  async detachPreset(
    @Param('id', uuidPipe) id: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Query() query: RemoveAlertPresetQueryDto,
    @Req() req?: RequestWithUser,
  ): Promise<AlertPresetDto> {
    return await this.presets.detach(id, itemId, adminActor(req), query.keepRules !== 'false');
  }
}
