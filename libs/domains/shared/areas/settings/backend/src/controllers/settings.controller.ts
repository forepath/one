import type { SettingsOverviewResponse, SettingStateView } from '@forepath/settings-api';
import { ProtectedValue } from '@forepath/shared/backend/util-versions';
import { Body, Controller, Delete, Get, Inject, Param, Put, Query, Req } from '@nestjs/common';
import type { Request } from 'express';

import { SETTINGS_PERMISSIONS } from '../constants/settings-area.tokens';
import { SettingsTargetDto } from '../dto/settings-target.dto';
import { UpsertSettingDto } from '../dto/upsert-setting.dto';
import { SettingsService } from '../services/settings.service';
import type { SettingsPermissions } from '../types/settings-area.types';
import { readSettingRequest } from '../utils/setting-request.utils';

/** The product sets the path and who may call it, see `createSettingsArea`. */
@Controller()
export class SettingsController {
  constructor(
    private readonly settings: SettingsService,
    @Inject(SETTINGS_PERMISSIONS) private readonly permissions: SettingsPermissions,
  ) {}

  @Get()
  async list(@Query() target: SettingsTargetDto, @Req() request: Request): Promise<SettingsOverviewResponse> {
    this.permissions.userIdOf(request);

    return await this.settings.getOverview(target);
  }

  @Put(':settingKey')
  @ProtectedValue<SettingsController>({
    key: (controller, request) => controller.getLockKey(request),
    version: (controller, request) => controller.getVersion(request),
    current: (controller, request) => controller.getCurrent(request),
  })
  async upsert(
    @Param('settingKey') settingKey: string,
    @Query() target: SettingsTargetDto,
    @Body() { value }: UpsertSettingDto,
    @Req() request: Request,
  ): Promise<SettingStateView> {
    return await this.settings.upsert(settingKey, value, target, this.permissions.userIdOf(request));
  }

  @Delete(':settingKey')
  @ProtectedValue<SettingsController>({
    key: (controller, request) => controller.getLockKey(request),
    version: (controller, request) => controller.getVersion(request),
    current: (controller, request) => controller.getCurrent(request),
  })
  async reset(
    @Param('settingKey') settingKey: string,
    @Query() target: SettingsTargetDto,
    @Req() request: Request,
  ): Promise<SettingStateView> {
    return await this.settings.reset(settingKey, target, this.permissions.userIdOf(request));
  }

  private getLockKey(request: Request): string {
    this.permissions.userIdOf(request);

    return this.settings.getLockKey(...readSettingRequest(request));
  }

  private async getVersion(request: Request): Promise<string> {
    return await this.settings.getVersion(...readSettingRequest(request));
  }

  private async getCurrent(request: Request): Promise<SettingStateView> {
    return await this.settings.getSetting(...readSettingRequest(request));
  }
}
