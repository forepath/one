import { CatalogPriceTargetType } from '@decabill/tax-currency-api';

/** Tenant-owned table and SQL that proves a target id belongs to a tenant (`$1` = target id, `$2` = tenant id). */
export const TARGET_TENANT_SQL: Readonly<Record<CatalogPriceTargetType, string>> = {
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
