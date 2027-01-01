import { getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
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

import { SHOP_ARTICLE_IMAGE_MAX_BYTES, SHOP_ARTICLE_IMAGES_MAX } from '../../shop/constants/shop.constants';
import type { UploadedVehicleFile } from '../../vehicles/services/vehicle-accidents.service';
import {
  InventoryArticleImagesService,
  type InventoryArticleImageResponseDto,
} from '../services/inventory-article-images.service';

const UUID = new ParseUUIDPipe({ version: '4' });

export class UploadInventoryArticleImageDto {
  @IsOptional()
  @IsString()
  @MaxLength(255)
  altText?: string | null;
}

export class UpdateInventoryArticleImageDto {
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

/** Shop pictures of inventory articles (admin). Customers read them through the shop catalog. */
@Controller('admin/billing/inventory/articles/:articleId/images')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
export class AdminInventoryArticleImagesController {
  constructor(private readonly images: InventoryArticleImagesService) {}

  @RequireScopes('inventory:admin')
  @Get()
  async list(@Param('articleId', UUID) articleId: string): Promise<InventoryArticleImageResponseDto[]> {
    return await this.images.list(articleId);
  }

  @RequireScopes('inventory:admin')
  @Post()
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: SHOP_ARTICLE_IMAGE_MAX_BYTES * 2, files: 1 } }))
  async upload(
    @Param('articleId', UUID) articleId: string,
    @UploadedFile() file: UploadedVehicleFile | undefined,
    @Body() dto: UploadInventoryArticleImageDto,
    @Req() req: RequestWithUser,
  ): Promise<InventoryArticleImageResponseDto> {
    return await this.images.upload(articleId, file, dto.altText, getUserFromRequest(req).userId ?? undefined);
  }

  @RequireScopes('inventory:admin')
  @Patch(':imageId')
  async update(
    @Param('articleId', UUID) articleId: string,
    @Param('imageId', UUID) imageId: string,
    @Body() dto: UpdateInventoryArticleImageDto,
  ): Promise<InventoryArticleImageResponseDto[]> {
    return await this.images.update(articleId, imageId, dto);
  }

  /** Picture content for the console editor (served as attachment with the detected type and `nosniff`). */
  @RequireScopes('inventory:admin')
  @Get(':imageId/content')
  async content(
    @Param('articleId', UUID) articleId: string,
    @Param('imageId', UUID) imageId: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const { row, buffer } = await this.images.read(articleId, imageId);

    res.setHeader('Content-Disposition', 'attachment; filename="picture"');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=300');

    return new StreamableFile(buffer, { type: row.contentType });
  }

  @RequireScopes('inventory:admin')
  @Delete(':imageId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async delete(
    @Param('articleId', UUID) articleId: string,
    @Param('imageId', UUID) imageId: string,
    @Req() req: RequestWithUser,
  ): Promise<void> {
    await this.images.delete(articleId, imageId, getUserFromRequest(req).userId ?? undefined);
  }
}
