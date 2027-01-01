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

import type { ServicePlanEntity } from '../../entities/service-plan.entity';
import { InventoryArticleImagesService } from '../../inventory/services/inventory-article-images.service';
import { ServicePlansRepository } from '../../repositories/service-plans.repository';
import { BillingAuditLogService } from '../../services/billing-audit-log.service';
import { StoredFileRegistryService } from '../../services/stored-file-registry.service';
import {
  sanitizeFileName,
  sniffAttachmentType,
  type UploadedVehicleFile,
} from '../../vehicles/services/vehicle-accidents.service';
import {
  SHOP_ARTICLE_IMAGE_CONTENT_TYPES,
  SHOP_ARTICLE_IMAGE_MAX_BYTES,
  SHOP_ARTICLE_IMAGES_MAX,
} from '../constants/shop.constants';
import { ServicePlanImageEntity } from '../entities/service-plan-image.entity';

export interface ServicePlanImageResponseDto {
  id: string;
  planId: string;
  fileName: string;
  contentType: string;
  byteSize: number;
  altText: string | null;
  position: number;
  createdAt: string;
}

/**
 * Picture of a plan in the plan responses (order catalog cards). Own plan pictures first; a plan without pictures shows
 * the pictures of its first included article that has some (`articleId` set: read through the shop article pictures).
 */
export interface ServicePlanImageRefDto {
  id: string;
  altText: string | null;
  contentType: string;
  articleId?: string;
}

const ALLOWED_TYPES = new Set<string>(SHOP_ARTICLE_IMAGE_CONTENT_TYPES);

/**
 * Catalog pictures of service plans: same rules as the shop article pictures (the content decides the type: JPEG, PNG,
 * WebP; files go to the signed file registry and are served with their detected type and `nosniff`).
 */
@Injectable()
export class ServicePlanImagesService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly plansRepository: ServicePlansRepository,
    private readonly articleImages: InventoryArticleImagesService,
    private readonly fileStorage: FileStorageService,
    private readonly storedFileRegistry: StoredFileRegistryService,
    private readonly auditLog: BillingAuditLogService,
  ) {}

  async list(planId: string): Promise<ServicePlanImageResponseDto[]> {
    await this.plansRepository.findByIdOrThrow(planId);

    return (await this.rowsFor([planId])).map(mapPlanImage);
  }

  /** Pictures of several plans of the current tenant, ordered per plan. */
  async rowsFor(planIds: string[]): Promise<ServicePlanImageEntity[]> {
    if (planIds.length === 0) {
      return [];
    }

    return await this.dataSource.getRepository(ServicePlanImageEntity).find({
      where: { tenantId: getRequiredTenantId(), planId: In([...new Set(planIds)]) },
      order: { position: 'ASC', createdAt: 'ASC', id: 'ASC' },
    });
  }

  /** Picture references per plan id (own pictures, else those of the first included article with pictures). */
  async refsFor(plans: ServicePlanEntity[]): Promise<Map<string, ServicePlanImageRefDto[]>> {
    const result = new Map<string, ServicePlanImageRefDto[]>();

    if (plans.length === 0) {
      return result;
    }

    const own = await this.rowsFor(plans.map((plan) => plan.id));
    const withoutOwn = plans.filter((plan) => !own.some((row) => row.planId === plan.id));
    const articleRows = await this.articleImages.rowsFor(
      withoutOwn.flatMap((plan) => (plan.inventoryArticles ?? []).map((entry) => entry.articleId)),
    );

    for (const plan of plans) {
      const planRows = own.filter((row) => row.planId === plan.id);

      if (planRows.length > 0) {
        result.set(
          plan.id,
          planRows.map((row) => ({ id: row.id, altText: row.altText ?? null, contentType: row.contentType })),
        );
        continue;
      }

      const articleId = (plan.inventoryArticles ?? [])
        .map((entry) => entry.articleId)
        .find((id) => articleRows.some((row) => row.articleId === id));

      result.set(
        plan.id,
        articleId
          ? articleRows
              .filter((row) => row.articleId === articleId)
              .map((row) => ({ id: row.id, altText: row.altText ?? null, contentType: row.contentType, articleId }))
          : [],
      );
    }

    return result;
  }

  async upload(
    planId: string,
    file: UploadedVehicleFile | undefined,
    altText: string | null | undefined,
    adminUserId?: string,
  ): Promise<ServicePlanImageResponseDto> {
    const plan = await this.plansRepository.findByIdOrThrow(planId);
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

    const repository = this.dataSource.getRepository(ServicePlanImageEntity);
    const existing = await repository.count({ where: { tenantId, planId } });

    if (existing >= SHOP_ARTICLE_IMAGES_MAX) {
      throw new BadRequestException(`At most ${SHOP_ARTICLE_IMAGES_MAX} pictures per plan`);
    }

    const id = randomUUID();
    const fileName = sanitizeFileName(file.originalname || 'picture', contentType);
    const storageKey = `${tenantId}/plans/${planId}/${id}-${fileName}`;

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
      planId,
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
      process: 'service_plan.image_added',
      level: 'info',
      message: `Added a picture to service plan ${plan.name}`,
      context: { planId, imageId: id, adminUserId },
    });

    return mapPlanImage(row);
  }

  async update(
    planId: string,
    imageId: string,
    patch: { altText?: string | null; position?: number },
  ): Promise<ServicePlanImageResponseDto[]> {
    const rows = await this.rowsFor([planId]);
    const target = rows.find((row) => row.id === imageId);

    if (!target) {
      throw new NotFoundException('Picture not found');
    }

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
        await manager.getRepository(ServicePlanImageEntity).save(row);
      }
    });

    return (await this.rowsFor([planId])).map(mapPlanImage);
  }

  /** Removes the picture from the plan (the signed file stays in the registry, like other archived files). */
  async delete(planId: string, imageId: string, adminUserId?: string): Promise<void> {
    const rows = await this.rowsFor([planId]);
    const target = rows.find((row) => row.id === imageId);

    if (!target) {
      throw new NotFoundException('Picture not found');
    }

    await this.dataSource.transaction(async (manager) => {
      await manager.getRepository(ServicePlanImageEntity).delete({ id: imageId, tenantId: target.tenantId });

      for (const [index, row] of rows.filter((row) => row.id !== imageId).entries()) {
        if (row.position !== index) {
          await manager.getRepository(ServicePlanImageEntity).update({ id: row.id }, { position: index });
        }
      }
    });
    await this.auditLog.log({
      process: 'service_plan.image_removed',
      level: 'info',
      message: `Removed a picture from service plan ${planId}`,
      context: { planId, imageId, adminUserId },
    });
  }

  /**
   * Picture content of a plan of the current tenant. `activeOnly` (customers): pictures of deactivated plans are "not
   * found", like the plans themselves.
   */
  async read(
    planId: string,
    imageId: string,
    options: { activeOnly: boolean },
  ): Promise<{ row: ServicePlanImageEntity; buffer: Buffer }> {
    const plan = await this.plansRepository.findById(planId);

    if (!plan || (options.activeOnly && !plan.isActive)) {
      throw new NotFoundException('Picture not found');
    }

    const row = await this.dataSource.getRepository(ServicePlanImageEntity).findOne({
      where: { id: imageId, planId, tenantId: getRequiredTenantId() },
    });

    if (!row || !ALLOWED_TYPES.has(row.contentType)) {
      throw new NotFoundException('Picture not found');
    }

    return { row, buffer: await this.fileStorage.readFile(FileStorageScope.inventoryImages, row.storageKey) };
  }
}

export function mapPlanImage(row: ServicePlanImageEntity): ServicePlanImageResponseDto {
  return {
    id: row.id,
    planId: row.planId,
    fileName: row.fileName,
    contentType: row.contentType,
    byteSize: Number(row.byteSize),
    altText: row.altText ?? null,
    position: row.position,
    createdAt: row.createdAt.toISOString(),
  };
}
