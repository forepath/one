import { runWithTenantId } from '@forepath/shared/backend';
import { BadRequestException } from '@nestjs/common';

import { resolveAccountingScope, type AccountingViewScope } from '../../accounting/utils/accounting-scope.util';
import type { BillingNotificationEventType } from '../../notifications/billing-notification.events';
import type { BillingNotificationPublisher } from '../../notifications/billing-notification.publisher';
import type { TenantsGlobalViewsConfigService } from '../../services/tenants-global-views-config.service';
import { resolveAdminViewTenant } from '../../utils/admin-view-tenant.util';
import { VEHICLES_ALL_TENANTS } from '../constants/vehicle.constants';

export type VehicleViewScope = AccountingViewScope;

/**
 * Read scope (TENANTS_ALLOW_GLOBAL_VIEWS): the request tenant by default; another tenant or `all` (read-only aggregate
 * across tenants) only for allowlisted tenants.
 */
export function resolveVehicleReadScope(
  globalViews: TenantsGlobalViewsConfigService,
  viewTenantId?: string | null,
): VehicleViewScope {
  return resolveAccountingScope(globalViews, viewTenantId);
}

/** Write tenant: the request tenant, or another tenant for allowlisted tenants. `all` is read-only. */
export function resolveVehicleWriteTenant(
  globalViews: TenantsGlobalViewsConfigService,
  viewTenantId?: string | null,
): string {
  if (viewTenantId?.trim() === VEHICLES_ALL_TENANTS) {
    throw new BadRequestException('Choose a tenant: the aggregate of all tenants is read-only');
  }

  return resolveAdminViewTenant(globalViews, viewTenantId);
}

/** SQL tenant condition for an aliased table (`$n` placeholder) or `TRUE` for the aggregate view. */
export function tenantCondition(scope: VehicleViewScope, alias: string, params: unknown[]): string {
  if (scope.tenantFilter === null) {
    return 'TRUE';
  }

  params.push(scope.tenantFilter);

  return `${alias}.tenant_id = $${params.length}`;
}

/** Publishes a fleet webhook event in the scope of the written tenant. Best effort. */
export function publishVehicleEvent(
  publisher: BillingNotificationPublisher | undefined,
  tenantId: string,
  type: BillingNotificationEventType,
  data: Record<string, unknown>,
): void {
  if (!publisher) {
    return;
  }

  try {
    runWithTenantId(tenantId, () => publisher.publish(type, { tenantId, ...data }));
  } catch {
    // Webhooks are best effort.
  }
}

/** Escapes LIKE wildcards of a search term. */
export function likeTerm(search: string): string {
  return `%${search.trim().replace(/[%_\\]/g, '\\$&')}%`;
}

export function toNumberOrNull(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }

  const parsed = Number(value);

  return Number.isFinite(parsed) ? parsed : null;
}

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/** `YYYY-MM-DD` plus months (end-of-month safe). */
export function addMonthsToDate(date: string, months: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();

  target.setUTCDate(Math.min(d, lastDay));

  return target.toISOString().slice(0, 10);
}

export function todayIso(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function addDaysToDate(date: string, days: number): string {
  const value = new Date(`${date}T00:00:00Z`);

  value.setUTCDate(value.getUTCDate() + days);

  return value.toISOString().slice(0, 10);
}

/** Driver grouping key of licence checks: `user:{id}` or `name:{normalized}`. */
export function driverKey(userId: string | null | undefined, name: string | null | undefined): string {
  if (userId) {
    return `user:${userId}`;
  }

  return `name:${(name ?? '').trim().toLowerCase().replace(/\s+/g, ' ')}`.slice(0, 300);
}

/** Reads a positive integer tenant setting from the environment (tenant overrides are applied by the settings layer). */
export function intSetting(key: string, fallback: number, min = 0, max = 100_000): number {
  const raw = process.env[key];
  const value = raw === undefined || raw.trim() === '' ? NaN : Number(raw);

  return Number.isInteger(value) && value >= min && value <= max ? value : fallback;
}
