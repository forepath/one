import type { CatalogPriceTargetType } from '@decabill/tax-currency-api';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, Repository } from 'typeorm';

import { TARGET_TENANT_SQL } from '../constants/catalog-price-targets.constants';
import { CatalogPriceEntity } from '../entities/catalog-price.entity';

/**
 * Explicit per-currency catalog prices. Reads are keyed by (target type, target id) only: target ids are globally
 * unique uuids and background jobs (price recalc, billing) read them outside a request tenant. Writes go through
 * `CatalogPricesService`, which checks that the target belongs to the current tenant and stamps it.
 */
@Injectable()
export class CatalogPricesRepository {
  constructor(
    @InjectRepository(CatalogPriceEntity)
    private readonly repository: Repository<CatalogPriceEntity>,
  ) {}

  /** Explicit prices of one item, sorted by currency. */
  async listForTarget(
    targetType: CatalogPriceTargetType,
    targetId: string,
    manager?: EntityManager,
  ): Promise<CatalogPriceEntity[]> {
    return await this.repo(manager).find({ where: { targetType, targetId }, order: { currency: 'ASC' } });
  }

  /** Explicit prices of many items of one type (optionally only in one currency). */
  async listForTargets(
    targetType: CatalogPriceTargetType,
    targetIds: string[],
    currency?: string,
    manager?: EntityManager,
  ): Promise<CatalogPriceEntity[]> {
    if (targetIds.length === 0) {
      return [];
    }

    return await this.repo(manager).find({
      where: { targetType, targetId: In([...new Set(targetIds)]), ...(currency ? { currency } : {}) },
      order: { currency: 'ASC' },
    });
  }

  async findOne(
    targetType: CatalogPriceTargetType,
    targetId: string,
    currency: string,
    manager?: EntityManager,
  ): Promise<CatalogPriceEntity | null> {
    return await this.repo(manager).findOne({ where: { targetType, targetId, currency } });
  }

  /** Inserts or updates the price of one item in one currency. */
  async upsert(
    tenantId: string,
    targetType: CatalogPriceTargetType,
    targetId: string,
    currency: string,
    amount: number,
    manager?: EntityManager,
  ): Promise<CatalogPriceEntity> {
    await (manager ?? this.repository.manager).query(
      `INSERT INTO billing_catalog_prices (tenant_id, target_type, target_id, currency, amount)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (target_type, target_id, currency)
       DO UPDATE SET amount = EXCLUDED.amount, tenant_id = EXCLUDED.tenant_id, updated_at = now()`,
      [tenantId, targetType, targetId, currency, amount],
    );

    return await this.repo(manager).findOneOrFail({ where: { targetType, targetId, currency } });
  }

  /** Removes the price of one item in one currency; `true` when a row was deleted. */
  async deleteOne(
    targetType: CatalogPriceTargetType,
    targetId: string,
    currency: string,
    manager?: EntityManager,
  ): Promise<boolean> {
    const result = await this.repo(manager).delete({ targetType, targetId, currency });

    return (result.affected ?? 0) > 0;
  }

  /** Removes every explicit price of an item (call when the item itself is deleted). */
  async deleteForTarget(targetType: CatalogPriceTargetType, targetId: string, manager?: EntityManager): Promise<void> {
    await this.repo(manager).delete({ targetType, targetId });
  }

  /** Whether the target exists and belongs to `tenantId`. */
  async targetBelongsToTenant(
    targetType: CatalogPriceTargetType,
    targetId: string,
    tenantId: string,
    manager?: EntityManager,
  ): Promise<boolean> {
    const rows = await (manager ?? this.repository.manager).query(TARGET_TENANT_SQL[targetType], [targetId, tenantId]);

    return Array.isArray(rows) && rows.length > 0;
  }

  async transaction<T>(work: (manager: EntityManager) => Promise<T>): Promise<T> {
    return await this.repository.manager.transaction(work);
  }

  private repo(manager?: EntityManager): Repository<CatalogPriceEntity> {
    return manager ? manager.getRepository(CatalogPriceEntity) : this.repository;
  }
}
