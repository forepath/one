import { randomUUID } from 'crypto';

import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { FileStorageScope, FileStorageService } from '@forepath/shared/backend/util-file-storage';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { DataSource, In } from 'typeorm';

import { BillingAuditLogService } from '../../services/billing-audit-log.service';
import { StoredFileRegistryService } from '../../services/stored-file-registry.service';
import {
  SHOP_ARTICLE_IMAGE_CONTENT_TYPES,
  SHOP_ARTICLE_IMAGE_MAX_BYTES,
  SHOP_ARTICLE_IMAGES_MAX,
} from '../../shop/constants/shop.constants';
import {
  sanitizeFileName,
  sniffAttachmentType,
  type UploadedVehicleFile,
} from '../../vehicles/services/vehicle-accidents.service';
import { InventoryArticleImageEntity } from '../entities/inventory-article-image.entity';
import { InventoryArticlesRepository } from '../repositories/inventory-articles.repository';

import { InventoryRealtimeNotifier } from './inventory-realtime-notifier.service';

export interface InventoryArticleImageResponseDto {
  id: string;
  articleId: string;
  fileName: string;
  contentType: string;
  byteSize: number;
  altText: string | null;
  position: number;
  createdAt: string;
}

const ALLOWED_TYPES = new Set<string>(SHOP_ARTICLE_IMAGE_CONTENT_TYPES);

/**
 * Shop pictures of inventory articles. The content decides the type (JPEG, PNG, WebP; the client's MIME type is not
 * trusted); files are registered in the signed file registry and served with their detected type and `nosniff`.
 */
@Injectable()
export class InventoryArticleImagesService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly articlesRepository: InventoryArticlesRepository,
    private readonly fileStorage: FileStorageService,
    private readonly storedFileRegistry: StoredFileRegistryService,
    private readonly auditLog: BillingAuditLogService,
    private readonly realtime: InventoryRealtimeNotifier,
  ) {}

  async list(articleId: string): Promise<InventoryArticleImageResponseDto[]> {
    await this.articlesRepository.findByIdOrThrow(articleId);

    return (await this.rowsFor([articleId])).map(mapImage);
  }

  /** Pictures of several articles of the current tenant, ordered per article. */
  async rowsFor(articleIds: string[]): Promise<InventoryArticleImageEntity[]> {
    if (articleIds.length === 0) {
      return [];
    }

    return await this.dataSource.getRepository(InventoryArticleImageEntity).find({
      where: { tenantId: getRequiredTenantId(), articleId: In([...new Set(articleIds)]) },
      order: { position: 'ASC', createdAt: 'ASC', id: 'ASC' },
    });
  }

  async upload(
    articleId: string,
    file: UploadedVehicleFile | undefined,
    altText: string | null | undefined,
    adminUserId?: string,
  ): Promise<InventoryArticleImageResponseDto> {
    const article = await this.articlesRepository.findByIdOrThrow(articleId);
    const tenantId = getRequiredTenantId();

    if (!file?.buffer?.length) {
      throw new BadRequestException('A file is required');
    }

    if (file.buffer.byteLength > SHOP_ARTICLE_IMAGE_MAX_BYTES) {
      throw new PayloadTooLargeException('The picture exceeds the maximum size');
    }

    const contentType = sniffAttachmentType(file.buffer);

    if (!contentType || !ALLOWED_TYPES.has(contentType)) {
      throw new UnsupportedMediaTypeException('Only JPEG, PNG and WebP pictures can be uploaded');
    }

    const repository = this.dataSource.getRepository(InventoryArticleImageEntity);
    const existing = await repository.count({ where: { tenantId, articleId } });

    if (existing >= SHOP_ARTICLE_IMAGES_MAX) {
      throw new BadRequestException(`At most ${SHOP_ARTICLE_IMAGES_MAX} pictures per article`);
    }

    const id = randomUUID();
    const fileName = sanitizeFileName(file.originalname || 'picture', contentType);
    const storageKey = `${tenantId}/articles/${articleId}/${id}-${fileName}`;

    await this.fileStorage.writeFile(FileStorageScope.inventoryImages, storageKey, file.buffer);

    const stored = await this.storedFileRegistry.registerFromBuffer({
      tenantId,
      scope: FileStorageScope.inventoryImages,
      storageKey,
      content: file.buffer,
    });
    const row = await repository.save({
      id,
      tenantId,
      articleId,
      storedFileId: stored.id,
      storageKey,
      fileName,
      contentType,
      byteSize: String(file.buffer.byteLength),
      altText: altText?.trim() || null,
      position: existing,
      createdByUserId: adminUserId ?? null,
    });

    await this.auditLog.log({
      process: 'inventory.article.image_added',
      level: 'info',
      message: `Added a shop picture to article ${article.articleNumber}`,
      context: { articleId, imageId: id, adminUserId },
    });
    await this.realtime.articlesChanged([articleId]);

    return mapImage(row);
  }

  async update(
    articleId: string,
    imageId: string,
    patch: { altText?: string | null; position?: number },
  ): Promise<InventoryArticleImageResponseDto[]> {
    const rows = await this.rowsFor([articleId]);
    const target = rows.find((row) => row.id === imageId);

    if (!target) {
      throw new NotFoundException('Picture not found');
    }

    const repository = this.dataSource.getRepository(InventoryArticleImageEntity);

    if (patch.altText !== undefined) {
      target.altText = patch.altText?.trim() || null;
    }

    const ordered = rows.filter((row) => row.id !== imageId);

    if (patch.position !== undefined) {
      ordered.splice(Math.max(0, Math.min(patch.position, ordered.length)), 0, target);
    } else {
      ordered.splice(rows.indexOf(target), 0, target);
    }

    await this.dataSource.transaction(async (manager) => {
      for (const [index, row] of ordered.entries()) {
        row.position = index;
        await manager.getRepository(InventoryArticleImageEntity).save(row);
      }
    });
    await this.realtime.articlesChanged([articleId]);

    return (
      await repository.find({
        where: { tenantId: getRequiredTenantId(), articleId },
        order: { position: 'ASC', createdAt: 'ASC', id: 'ASC' },
      })
    ).map(mapImage);
  }

  /** Removes the picture from the article (the signed file stays in the registry, like other archived files). */
  async delete(articleId: string, imageId: string, adminUserId?: string): Promise<void> {
    const rows = await this.rowsFor([articleId]);
    const target = rows.find((row) => row.id === imageId);

    if (!target) {
      throw new NotFoundException('Picture not found');
    }

    await this.dataSource.transaction(async (manager) => {
      await manager.getRepository(InventoryArticleImageEntity).delete({ id: imageId, tenantId: target.tenantId });

      for (const [index, row] of rows.filter((row) => row.id !== imageId).entries()) {
        if (row.position !== index) {
          await manager.getRepository(InventoryArticleImageEntity).update({ id: row.id }, { position: index });
        }
      }
    });
    await this.auditLog.log({
      process: 'inventory.article.image_removed',
      level: 'info',
      message: `Removed a shop picture from article ${articleId}`,
      context: { articleId, imageId, adminUserId },
    });
    await this.realtime.articlesChanged([articleId]);
  }

  /** Picture content of an article of the current tenant (callers decide whether the article is visible). */
  async read(articleId: string, imageId: string): Promise<{ row: InventoryArticleImageEntity; buffer: Buffer }> {
    const row = await this.dataSource.getRepository(InventoryArticleImageEntity).findOne({
      where: { id: imageId, articleId, tenantId: getRequiredTenantId() },
    });

    if (!row || !ALLOWED_TYPES.has(row.contentType)) {
      throw new NotFoundException('Picture not found');
    }

    return { row, buffer: await this.fileStorage.readFile(FileStorageScope.inventoryImages, row.storageKey) };
  }
}

export function mapImage(row: InventoryArticleImageEntity): InventoryArticleImageResponseDto {
  return {
    id: row.id,
    articleId: row.articleId,
    fileName: row.fileName,
    contentType: row.contentType,
    byteSize: Number(row.byteSize),
    altText: row.altText ?? null,
    position: row.position,
    createdAt: row.createdAt.toISOString(),
  };
}
