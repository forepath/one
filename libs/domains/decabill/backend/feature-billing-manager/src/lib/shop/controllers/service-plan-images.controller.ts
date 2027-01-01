import { getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, SignedIn, UserRole, UsersRoles } from '@forepath/identity/backend';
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
  Req,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import type { Response } from 'express';

import { canViewInternalPricing } from '../../utils/internal-pricing-visibility.util';
import type { UploadedVehicleFile } from '../../vehicles/services/vehicle-accidents.service';
import { SHOP_ARTICLE_IMAGE_MAX_BYTES, SHOP_ARTICLE_IMAGES_MAX } from '../constants/shop.constants';
import { ServicePlanImagesService, type ServicePlanImageResponseDto } from '../services/service-plan-images.service';

const UUID = new ParseUUIDPipe({ version: '4' });

export class UploadServicePlanImageDto {
  @IsOptional()
  @IsString()
  @MaxLength(255)
  altText?: string | null;
}

export class UpdateServicePlanImageDto {
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(255)
  altText?: string | null;

  /** New position (0 = first / cover picture). */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(SHOP_ARTICLE_IMAGES_MAX)
  position?: number;
}

/**
 * Catalog pictures of service plans: managed by admins and managers, read by everyone who can read the catalog
 * (customers only for active plans).
 */
@SignedIn()
@Controller('service-plans/:planId/images')
export class ServicePlanImagesController {
  constructor(private readonly images: ServicePlanImagesService) {}

  @RequireScopes('catalog:admin')
  @UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
  @Get()
  async list(@Param('planId', UUID) planId: string): Promise<ServicePlanImageResponseDto[]> {
    return await this.images.list(planId);
  }

  @RequireScopes('catalog:admin')
  @UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
  @Post()
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: SHOP_ARTICLE_IMAGE_MAX_BYTES * 2, files: 1 } }))
  async upload(
    @Param('planId', UUID) planId: string,
    @UploadedFile() file: UploadedVehicleFile | undefined,
    @Body() dto: UploadServicePlanImageDto,
    @Req() req: RequestWithUser,
  ): Promise<ServicePlanImageResponseDto> {
    return await this.images.upload(planId, file, dto.altText, getUserFromRequest(req).userId ?? undefined);
  }

  @RequireScopes('catalog:admin')
  @UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
  @Patch(':imageId')
  async update(
    @Param('planId', UUID) planId: string,
    @Param('imageId', UUID) imageId: string,
    @Body() dto: UpdateServicePlanImageDto,
  ): Promise<ServicePlanImageResponseDto[]> {
    return await this.images.update(planId, imageId, dto);
  }

  /** Picture content (served as attachment with the detected type and `nosniff`; the console reads it as blob). */
  @RequireScopes('catalog:read')
  @Get(':imageId/content')
  async content(
    @Param('planId', UUID) planId: string,
    @Param('imageId', UUID) imageId: string,
    @Req() req: RequestWithUser,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const { row, buffer } = await this.images.read(planId, imageId, { activeOnly: !canViewInternalPricing(req) });

    res.setHeader('Content-Disposition', 'attachment; filename="picture"');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=300');

    return new StreamableFile(buffer, { type: row.contentType });
  }

  @RequireScopes('catalog:admin')
  @UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
  @Delete(':imageId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async delete(
    @Param('planId', UUID) planId: string,
    @Param('imageId', UUID) imageId: string,
    @Req() req: RequestWithUser,
  ): Promise<void> {
    await this.images.delete(planId, imageId, getUserFromRequest(req).userId ?? undefined);
  }
}
