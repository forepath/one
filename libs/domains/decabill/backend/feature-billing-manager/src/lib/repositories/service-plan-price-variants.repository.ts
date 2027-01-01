import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';

import { ServicePlanPriceVariantEntity } from '../entities/service-plan-price-variant.entity';

export type ServicePlanPriceVariantInput = Pick<
  ServicePlanPriceVariantEntity,
  | 'providerId'
  | 'region'
  | 'serverType'
  | 'basePrice'
  | 'providerPrice'
  | 'providerCurrency'
  | 'isAvailable'
  | 'runDate'
>;

const UPSERT_CHUNK = 500;

@Injectable()
export class ServicePlanPriceVariantsRepository {
  constructor(
    @InjectRepository(ServicePlanPriceVariantEntity)
    private readonly repository: Repository<ServicePlanPriceVariantEntity>,
  ) {}

  async findByPlanId(servicePlanId: string): Promise<ServicePlanPriceVariantEntity[]> {
    return await this.repository.find({
      where: { servicePlanId, tenantId: getRequiredTenantId() },
      order: { providerId: 'ASC', region: 'ASC', serverType: 'ASC' },
    });
  }

  async findOne(
    servicePlanId: string,
    key: Pick<ServicePlanPriceVariantEntity, 'providerId' | 'region' | 'serverType'>,
  ): Promise<ServicePlanPriceVariantEntity | null> {
    return await this.repository.findOne({
      where: {
        servicePlanId,
        tenantId: getRequiredTenantId(),
        providerId: key.providerId,
        region: key.region,
        serverType: key.serverType,
      },
    });
  }

  /** Replaces the plan's rows with the result of a run: writes `rows`, deletes `removedIds`. */
  async saveRun(servicePlanId: string, rows: ServicePlanPriceVariantInput[], removedIds: string[]): Promise<void> {
    const tenantId = getRequiredTenantId();

    await this.repository.manager.transaction(async (manager) => {
      const repository = manager.getRepository(ServicePlanPriceVariantEntity);

      for (let index = 0; index < rows.length; index += UPSERT_CHUNK) {
        await repository.upsert(
          rows.slice(index, index + UPSERT_CHUNK).map((row) => ({ ...row, servicePlanId, tenantId })),
          ['servicePlanId', 'providerId', 'region', 'serverType'],
        );
      }

      if (removedIds.length > 0) {
        await repository.delete({ id: In(removedIds), servicePlanId, tenantId });
      }
    });
  }
}
