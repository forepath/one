import type { InstalledPackage } from '@forepath/packages-api';
import { RequireInteractiveSession } from '@forepath/shared/backend/util-access';
import { Body, Controller, Get, HttpCode, HttpStatus, Inject, Logger, Post, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';

import { PACKAGES_ACCESS } from '../constants/packages.tokens';
import { ConfirmPackageDto } from '../dto/confirm-package.dto';
import { PackagesGuard } from '../guards/packages.guard';
import { PackagesService } from '../services/packages.service';
import type { PackagesAccess } from '../types/packages-area.types';

/**
 * The product sets the path and who may call it, see `createPackagesArea`. Access tokens cannot be used: whoever steals
 * one could otherwise let foreign code into the application.
 */
@Controller()
@RequireInteractiveSession()
@UseGuards(PackagesGuard)
export class PackagesController {
  private readonly logger = new Logger(PackagesController.name);

  constructor(
    private readonly packages: PackagesService,
    @Inject(PACKAGES_ACCESS) private readonly access: PackagesAccess,
  ) {}

  @Get()
  async list(): Promise<InstalledPackage[]> {
    return await this.packages.list();
  }

  @Post('confirmations')
  @HttpCode(HttpStatus.NO_CONTENT)
  async confirm(@Body() { checksum }: ConfirmPackageDto, @Req() request: Request): Promise<void> {
    const confirmed = await this.packages.confirm(checksum, this.access.userIdOf(request));

    this.logger.log(`${await this.access.nameOf(request)}: confirmed the package ${confirmed.name} (${checksum})`);
    await this.access.record?.(confirmed, request);
  }
}
