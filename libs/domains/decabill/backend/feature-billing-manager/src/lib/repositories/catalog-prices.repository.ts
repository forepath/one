import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, Repository } from 'typeorm';

import { CatalogPriceTargetType } from '../constants/catalog-price.constants';
import { CatalogPriceEntity } from '../entities/catalog-price.entity';

/** Tenant-owned table and SQL that proves a target id belongs to a tenant (`$1` = target id, `$2` = tenant id). */
const TARGET_TENANT_SQL: Record<CatalogPriceTargetType, string> = {
  [CatalogPriceTargetType.SERVICE_PLAN]: `SELECT 1 FROM billing_service_plans WHERE id = $1 AND tenant_id = $2`,
  [CatalogPriceTargetType.ADDON]: `SELECT 1 FROM billing_addons WHERE id = $1 AND tenant_id = $2`,
  [CatalogPriceTargetType.METER]: `SELECT 1 FROM billing_meters WHERE id = $1 AND tenant_id = $2`,
  [CatalogPriceTargetType.PROMOTION]: `SELECT 1 FROM billing_promotions WHERE id = $1 AND tenant_id = $2`,
  [CatalogPriceTargetType.INVENTORY_ARTICLE]: `SELECT 1 FROM billing_inventory_articles WHERE id = $1 AND tenant_id = $2`,
  [CatalogPriceTargetType.SHIPPING_RATE]: `SELECT 1 FROM billing_shipping_rates WHERE id = $1 AND tenant_id = $2`,
  [CatalogPriceTargetType.SHIPPING_ZONE]: `SELECT 1 FROM billing_shipping_zones WHERE id = $1 AND tenant_id = $2`,
  // Projects have no tenant column: their tenant is the assigned customer's.
  [CatalogPriceTargetType.PROJECT_HOURLY_RATE]: `SELECT 1 FROM billing_projects p JOIN users u ON u.id = p.user_id
     WHERE p.id = $1 AND u.tenant_id = $2`,
  [CatalogPriceTargetType.PROJECT_TRAVEL_KM]: `SELECT 1 FROM billing_projects p JOIN users u ON u.id = p.user_id
     WHERE p.id = $1 AND u.tenant_id = $2`,
  [CatalogPriceTargetType.PROJECT_TRAVEL_HOUR]: `SELECT 1 FROM billing_projects p JOIN users u ON u.id = p.user_id
     WHERE p.id = $1 AND u.tenant_id = $2`,
  [CatalogPriceTargetType.EMPLOYEE_HOURLY_RATE]: `SELECT 1 FROM billing_employee_profiles WHERE id = $1 AND tenant_id = $2`,
  [CatalogPriceTargetType.SERVICE_PLAN_METER]: `SELECT 1 FROM billing_service_plan_meters m
     JOIN billing_service_plans p ON p.id = m.service_plan_id WHERE m.id = $1 AND p.tenant_id = $2`,
  [CatalogPriceTargetType.SERVICE_TYPE_METER]: `SELECT 1 FROM billing_service_type_meters m
     JOIN billing_service_types t ON t.id = m.service_type_id WHERE m.id = $1 AND t.tenant_id = $2`,
  [CatalogPriceTargetType.ADDON_METER]: `SELECT 1 FROM billing_addon_meters m
     JOIN billing_addons a ON a.id = m.addon_id WHERE m.id = $1 AND a.tenant_id = $2`,
  // Customer cloud price set: same items as their standard targets.
  [CatalogPriceTargetType.SERVICE_PLAN_CUSTOMER_CLOUD]: `SELECT 1 FROM billing_service_plans WHERE id = $1 AND tenant_id = $2`,
  [CatalogPriceTargetType.ADDON_CUSTOMER_CLOUD]: `SELECT 1 FROM billing_addons WHERE id = $1 AND tenant_id = $2`,
  [CatalogPriceTargetType.SERVICE_PLAN_METER_CUSTOMER_CLOUD]: `SELECT 1 FROM billing_service_plan_meters m
     JOIN billing_service_plans p ON p.id = m.service_plan_id WHERE m.id = $1 AND p.tenant_id = $2`,
  [CatalogPriceTargetType.SERVICE_TYPE_METER_CUSTOMER_CLOUD]: `SELECT 1 FROM billing_service_type_meters m
     JOIN billing_service_types t ON t.id = m.service_type_id WHERE m.id = $1 AND t.tenant_id = $2`,
  [CatalogPriceTargetType.ADDON_METER_CUSTOMER_CLOUD]: `SELECT 1 FROM billing_addon_meters m
     JOIN billing_addons a ON a.id = m.addon_id WHERE m.id = $1 AND a.tenant_id = $2`,
  // Setup fee and first rate: prices of the same plan or add-on.
  [CatalogPriceTargetType.SERVICE_PLAN_SETUP]: `SELECT 1 FROM billing_service_plans WHERE id = $1 AND tenant_id = $2`,
  [CatalogPriceTargetType.SERVICE_PLAN_FIRST]: `SELECT 1 FROM billing_service_plans WHERE id = $1 AND tenant_id = $2`,
  [CatalogPriceTargetType.ADDON_SETUP]: `SELECT 1 FROM billing_addons WHERE id = $1 AND tenant_id = $2`,
  [CatalogPriceTargetType.ADDON_FIRST]: `SELECT 1 FROM billing_addons WHERE id = $1 AND tenant_id = $2`,
  [CatalogPriceTargetType.SERVICE_PLAN_SETUP_CUSTOMER_CLOUD]: `SELECT 1 FROM billing_service_plans WHERE id = $1 AND tenant_id = $2`,
  [CatalogPriceTargetType.SERVICE_PLAN_FIRST_CUSTOMER_CLOUD]: `SELECT 1 FROM billing_service_plans WHERE id = $1 AND tenant_id = $2`,
  [CatalogPriceTargetType.ADDON_SETUP_CUSTOMER_CLOUD]: `SELECT 1 FROM billing_addons WHERE id = $1 AND tenant_id = $2`,
  [CatalogPriceTargetType.ADDON_FIRST_CUSTOMER_CLOUD]: `SELECT 1 FROM billing_addons WHERE id = $1 AND tenant_id = $2`,
};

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
  async findForTarget(
    targetType: CatalogPriceTargetType,
    targetId: string,
    manager?: EntityManager,
  ): Promise<CatalogPriceEntity[]> {
    return await this.repo(manager).find({ where: { targetType, targetId }, order: { currency: 'ASC' } });
  }

  /** Explicit prices of many items of one type (optionally only in one currency). */
  async findForTargets(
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

  private repo(manager?: EntityManager): Repository<CatalogPriceEntity> {
    return manager ? manager.getRepository(CatalogPriceEntity) : this.repository;
  }
}
